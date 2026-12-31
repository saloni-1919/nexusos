import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { and, desc, eq } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import mysql from "mysql2/promise";
import pg from "pg";
import { CronExpressionParser } from "cron-parser";
import {
  backgroundJobs,
  connectorIngestions,
  dataConnections,
  datasetRows,
  datasets,
  datasetSnapshots,
} from "@db/schema";
import { getDb } from "../queries/connection";
import { decryptSecret, encryptSecret, randomToken } from "./crypto";
import { env } from "../lib/env";

const MAX_ROWS = 5_000;
const MAX_DATASET_ROWS = 10_000;
const MAX_PAGES = 25;
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
const MAX_ROW_BYTES = 64 * 1024;
const MAX_COLUMNS = 200;
const DEFAULT_TIMEOUT_MS = 10_000;
const SUPPORTED_TYPES = new Set(["rest_api", "json", "csv", "mysql", "postgres"]);
const SECRET_KEY = /(password|passwd|secret|token|api[_-]?key|authorization|credential|private[_-]?key)/i;
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

type Connection = typeof dataConnections.$inferSelect;
type Dataset = typeof datasets.$inferSelect;
type Job = typeof backgroundJobs.$inferSelect;
type Row = Record<string, unknown>;
type Credentials = Record<string, unknown>;
type ConnectorResult = {
  rows: Row[];
  byteCount: number;
  pageCount: number;
};

export class ConnectorError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConnectorError";
  }
}

function stringValue(value: unknown, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function numberValue(value: unknown, fallback: number, minimum: number, maximum: number) {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(maximum, Math.max(minimum, Math.trunc(parsed)));
}

function timeoutFor(config: Record<string, unknown>) {
  return numberValue(config.timeoutMs, DEFAULT_TIMEOUT_MS, 250, 30_000);
}

function requireIdentifier(value: unknown, label: string, optional = false) {
  if (optional && (value === undefined || value === null || value === "")) return null;
  const identifier = stringValue(value);
  if (!IDENTIFIER.test(identifier)) throw new ConnectorError(`${label} must be a simple SQL identifier`);
  return identifier;
}

export function validateConnectorConfiguration(type: string, config: Record<string, unknown>, credentials: Credentials = {}) {
  if (JSON.stringify(config).length > 32_000 || JSON.stringify(credentials).length > 32_000) {
    throw new ConnectorError("Connector configuration is too large");
  }
  for (const [key, value] of Object.entries(config)) {
    if (SECRET_KEY.test(key)) throw new ConnectorError(`Store ${key} in encrypted credentials, not public configuration`);
    if (typeof value === "string" && value.length > 8_000) throw new ConnectorError(`Connector setting ${key} is too long`);
  }
  if (SUPPORTED_TYPES.has(type) && ["rest_api", "json", "csv"].includes(type)) {
    let url: URL;
    try { url = new URL(stringValue(config.url)); }
    catch { throw new ConnectorError("A valid connector URL is required"); }
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
      throw new ConnectorError("Connector URL must be HTTP(S) without embedded credentials");
    }
    if (env.isProduction && url.protocol !== "https:") {
      throw new ConnectorError("Production connector URLs must use HTTPS");
    }
    const pagination = stringValue(config.pagination, "none");
    if (!["none", "page", "cursor"].includes(pagination)) throw new ConnectorError("Unsupported REST pagination mode");
    const format = type === "rest_api" ? stringValue(config.format, "json") : type;
    if (!["json", "csv"].includes(format)) throw new ConnectorError("Only JSON and CSV HTTP ingestion are supported");
  }
  if (["mysql", "postgres"].includes(type)) {
    if (!stringValue(config.host) || !stringValue(config.database)) {
      throw new ConnectorError("Database host and database name are required");
    }
    requireIdentifier(config.table, "Source table");
    requireIdentifier(config.schema, "Source schema", true);
    requireIdentifier(config.incrementalColumn, "Incremental column", true);
    if (Array.isArray(config.columns)) {
      if (config.columns.length > MAX_COLUMNS) throw new ConnectorError("Too many selected columns");
      config.columns.forEach((column) => requireIdentifier(column, "Source column"));
    }
  }
}

function credentialsFor(connection: Connection): Credentials {
  if (!connection.credentials) return {};
  try {
    const parsed = JSON.parse(decryptSecret(connection.credentials)) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("shape");
    return parsed as Credentials;
  } catch {
    throw new ConnectorError("Stored connector credentials could not be decrypted");
  }
}

export function encryptConnectorCredentials(credentials: Credentials) {
  return Object.keys(credentials).length ? encryptSecret(JSON.stringify(credentials)) : null;
}

function privateIpv4(address: string) {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b] = parts;
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19 || b === 51)) || (a === 203 && b === 0);
}

function privateAddress(address: string) {
  const normalized = address.toLowerCase().split("%")[0];
  if (isIP(normalized) === 4) return privateIpv4(normalized);
  if (isIP(normalized) === 6) {
    if (normalized.startsWith("::ffff:")) {
      const mapped = normalized.slice(7);
      if (isIP(mapped) === 4) return privateIpv4(mapped);
    }
    return normalized === "::" || normalized === "::1" || normalized.startsWith("fc") ||
      normalized.startsWith("fd") || normalized.startsWith("fe8") || normalized.startsWith("fe9") ||
      normalized.startsWith("fea") || normalized.startsWith("feb") || normalized.startsWith("ff");
  }
  return true;
}

function privateNetworkAllowed() {
  return !env.isProduction && process.env.CONNECTOR_ALLOW_PRIVATE_NETWORK === "true";
}

async function assertSafeHost(hostname: string, allowPrivate = privateNetworkAllowed()) {
  if (hostname.toLowerCase() === "localhost" && !allowPrivate) throw new ConnectorError("Local network connections are blocked");
  const addresses = isIP(hostname) ? [{ address: hostname }] : await lookup(hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(({ address }) => privateAddress(address))) {
    if (!allowPrivate) throw new ConnectorError("Private, loopback, link-local, and reserved connector addresses are blocked");
  }
}

export async function assertSafeConnectorUrl(value: string, options: { allowPrivate?: boolean } = {}) {
  let url: URL;
  try { url = new URL(value); } catch { throw new ConnectorError("Invalid connector URL"); }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new ConnectorError("Connector URL must be HTTP(S) without embedded credentials");
  }
  if (env.isProduction && url.protocol !== "https:") throw new ConnectorError("Production connector URLs must use HTTPS");
  await assertSafeHost(url.hostname, options.allowPrivate ?? privateNetworkAllowed());
  return url;
}

function pathValue(value: unknown, path: string): unknown {
  if (!path) return value;
  return path.split(".").reduce<unknown>((current, key) => {
    if (!current || typeof current !== "object" || Array.isArray(current)) return undefined;
    return (current as Record<string, unknown>)[key];
  }, value);
}

function normalizeValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return null;
  if (["string", "boolean"].includes(typeof value)) return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : String(value);
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return value.toString("base64");
  if (depth >= 4) return String(value);
  if (Array.isArray(value)) return value.slice(0, 200).map((item) => normalizeValue(item, depth + 1));
  if (typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).slice(0, MAX_COLUMNS)
      .map(([key, item]) => [key, normalizeValue(item, depth + 1)]));
  }
  return String(value);
}

function normalizeRows(values: unknown[]): Row[] {
  return values.map((value) => {
    const normalized = normalizeValue(value);
    const row = normalized && typeof normalized === "object" && !Array.isArray(normalized)
      ? normalized as Row
      : { value: normalized };
    if (Buffer.byteLength(JSON.stringify(row)) > MAX_ROW_BYTES) throw new ConnectorError("A connector row exceeds the 64 KiB row limit");
    if (Object.keys(row).length > MAX_COLUMNS) throw new ConnectorError("A connector row exceeds the column limit");
    return row;
  });
}

function extractRows(payload: unknown, dataPath: string): unknown[] {
  const selected = pathValue(payload, dataPath);
  if (Array.isArray(selected)) return selected;
  if (!dataPath && payload && typeof payload === "object") {
    for (const key of ["data", "items", "results", "records"]) {
      const candidate = (payload as Record<string, unknown>)[key];
      if (Array.isArray(candidate)) return candidate;
    }
  }
  if (selected === null || selected === undefined) return [];
  throw new ConnectorError("Connector response did not contain a row array at the configured data path");
}

function parseCsv(text: string): unknown[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { field += '"'; index += 1; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n") { row.push(field.replace(/\r$/, "")); rows.push(row); row = []; field = ""; }
    else field += char;
  }
  if (quoted) throw new ConnectorError("Malformed CSV response");
  if (field || row.length) { row.push(field.replace(/\r$/, "")); rows.push(row); }
  if (!rows.length) return [];
  const headers = rows[0].map((header, index) => header.trim() || `column_${index + 1}`);
  if (new Set(headers).size !== headers.length || headers.length > MAX_COLUMNS) throw new ConnectorError("CSV headers are invalid or duplicated");
  return rows.slice(1).filter((values) => values.some((value) => value !== "")).map((values) =>
    Object.fromEntries(headers.map((header, index) => [header, values[index] ?? null])),
  );
}

async function readBoundedBody(response: Response) {
  const length = Number(response.headers.get("content-length") || 0);
  if (length > MAX_RESPONSE_BYTES) throw new ConnectorError("Connector response exceeds the 5 MiB limit");
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      throw new ConnectorError("Connector response exceeds the 5 MiB limit");
    }
    chunks.push(value);
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { combined.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(combined);
}

function requestHeaders(credentials: Credentials) {
  const headers: Record<string, string> = { Accept: "application/json, text/csv;q=0.9", "User-Agent": "NexusOS-Connector/1.0" };
  const custom = credentials.headers;
  if (custom && typeof custom === "object" && !Array.isArray(custom)) {
    for (const [key, value] of Object.entries(custom as Record<string, unknown>).slice(0, 20)) {
      if (["host", "content-length", "connection", "transfer-encoding"].includes(key.toLowerCase())) continue;
      if (typeof value === "string") headers[key] = value;
    }
  }
  const bearer = stringValue(credentials.bearerToken);
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  const apiKey = stringValue(credentials.apiKey);
  if (apiKey) headers[stringValue(credentials.apiKeyHeader, "X-API-Key")] = apiKey;
  const username = stringValue(credentials.username);
  if (username) headers.Authorization = `Basic ${Buffer.from(`${username}:${stringValue(credentials.password)}`).toString("base64")}`;
  return headers;
}

async function fetchChecked(url: URL, credentials: Credentials, timeoutMs: number) {
  let current = url;
  for (let redirect = 0; redirect <= 3; redirect += 1) {
    await assertSafeConnectorUrl(current.toString());
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(current, {
        headers: requestHeaders(credentials), redirect: "manual", signal: controller.signal,
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");
        if (!location) throw new ConnectorError("Connector redirect did not include a location");
        const next = new URL(location, current);
        if (next.origin !== current.origin) throw new ConnectorError("Cross-origin connector redirects are blocked");
        current = next;
        continue;
      }
      if (!response.ok) throw new ConnectorError(`Connector returned HTTP ${response.status}`);
      return response;
    } catch (error) {
      if (error instanceof ConnectorError) throw error;
      if (error instanceof Error && error.name === "AbortError") throw new ConnectorError("Connector request timed out");
      throw new ConnectorError("Connector network request failed");
    } finally {
      clearTimeout(timer);
    }
  }
  throw new ConnectorError("Too many connector redirects");
}

async function fetchRestRows(connection: Connection, maximumRows: number, checkpoint?: Record<string, unknown>): Promise<ConnectorResult> {
  const config = connection.config;
  const credentials = credentialsFor(connection);
  const base = await assertSafeConnectorUrl(stringValue(config.url));
  const format = connection.type === "rest_api" ? stringValue(config.format, "json") : connection.type;
  const pagination = stringValue(config.pagination, "none");
  const pageSize = numberValue(config.pageSize, 100, 1, 1_000);
  const rows: Row[] = [];
  let pageCount = 0;
  let byteCount = 0;
  let cursor = checkpoint?.cursor ? String(checkpoint.cursor) : "";

  while (pageCount < MAX_PAGES && rows.length < maximumRows) {
    const url = new URL(base);
    if (checkpoint?.value && stringValue(config.incrementalParam)) {
      url.searchParams.set(stringValue(config.incrementalParam), String(checkpoint.value));
    }
    if (pagination === "page") {
      url.searchParams.set(stringValue(config.pageParam, "page"), String(pageCount + numberValue(config.pageStart, 1, 0, 1_000_000)));
      url.searchParams.set(stringValue(config.pageSizeParam, "pageSize"), String(pageSize));
    }
    if (pagination === "cursor" && cursor) url.searchParams.set(stringValue(config.cursorParam, "cursor"), cursor);
    const response = await fetchChecked(url, credentials, timeoutFor(config));
    const text = await readBoundedBody(response);
    byteCount += Buffer.byteLength(text);
    let payload: unknown;
    try { payload = format === "csv" ? parseCsv(text) : JSON.parse(text); }
    catch (error) {
      if (error instanceof ConnectorError) throw error;
      throw new ConnectorError(`Connector returned invalid ${format.toUpperCase()}`);
    }
    const pageRows = normalizeRows(extractRows(payload, stringValue(config.dataPath)));
    rows.push(...pageRows.slice(0, maximumRows - rows.length));
    pageCount += 1;
    if (pagination === "none" || rows.length >= maximumRows) break;
    if (pagination === "cursor") {
      const next = pathValue(payload, stringValue(config.cursorPath, "nextCursor"));
      if (next === null || next === undefined || next === "" || String(next) === cursor) break;
      cursor = String(next);
    } else {
      const next = pathValue(payload, stringValue(config.nextPath));
      if (stringValue(config.nextPath) ? !next : pageRows.length < pageSize) break;
    }
  }
  if (pageCount >= MAX_PAGES && pagination !== "none") throw new ConnectorError("Connector pagination exceeded the 25-page limit");
  return { rows, byteCount, pageCount };
}

async function withTimeout<T>(operation: Promise<T>, timeoutMs: number, onTimeout: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => { onTimeout(); reject(new ConnectorError("Database connector timed out")); }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer!);
  }
}

function selectedColumns(config: Record<string, unknown>, dialect: "mysql" | "postgres") {
  const columns = Array.isArray(config.columns) && config.columns.length ? config.columns : null;
  if (!columns) return "*";
  return columns.map((column) => {
    const identifier = requireIdentifier(column, "Source column")!;
    return dialect === "mysql" ? `\`${identifier}\`` : `"${identifier}"`;
  }).join(", ");
}

function tableName(config: Record<string, unknown>, dialect: "mysql" | "postgres") {
  const table = requireIdentifier(config.table, "Source table")!;
  const schema = requireIdentifier(config.schema, "Source schema", true);
  const quote = (value: string) => dialect === "mysql" ? `\`${value}\`` : `"${value}"`;
  return schema ? `${quote(schema)}.${quote(table)}` : quote(table);
}

function databaseAddress(config: Record<string, unknown>, type: "mysql" | "postgres") {
  return {
    host: stringValue(config.host),
    port: numberValue(config.port, type === "mysql" ? 3306 : 5432, 1, 65535),
    database: stringValue(config.database),
  };
}

async function fetchMysqlRows(connection: Connection, maximumRows: number, checkpoint?: Record<string, unknown>, sample = false): Promise<ConnectorResult> {
  const config = connection.config;
  const credentials = credentialsFor(connection);
  const address = databaseAddress(config, "mysql");
  await assertSafeHost(address.host);
  requireIdentifier(config.table, "Source table");
  const timeoutMs = timeoutFor(config);
  const client = await mysql.createConnection({
    ...address,
    user: stringValue(credentials.username),
    password: stringValue(credentials.password),
    connectTimeout: timeoutMs,
    multipleStatements: false,
    ssl: config.ssl ? { rejectUnauthorized: true } : undefined,
  });
  try {
    const rows = await withTimeout((async () => {
      await client.query("SET SESSION TRANSACTION READ ONLY");
      await client.query("START TRANSACTION READ ONLY");
      const incrementalColumn = requireIdentifier(config.incrementalColumn, "Incremental column", true);
      const incremental = incrementalColumn && checkpoint?.value !== undefined;
      const where = incremental ? ` WHERE \`${incrementalColumn}\` > ?` : "";
      const order = incrementalColumn ? ` ORDER BY \`${incrementalColumn}\`` : "";
      const sql = `SELECT ${selectedColumns(config, "mysql")} FROM ${tableName(config, "mysql")}${where}${order} LIMIT ${sample ? maximumRows : maximumRows + 1}`;
      const [result] = await client.query(sql, incremental ? [checkpoint!.value] : []);
      if (!Array.isArray(result)) throw new ConnectorError("MySQL connector did not return rows");
      if (!sample && result.length > maximumRows) throw new ConnectorError("MySQL result exceeds the configured row limit");
      await client.query("ROLLBACK");
      return normalizeRows(result);
    })(), timeoutMs, () => client.destroy());
    return { rows, byteCount: Buffer.byteLength(JSON.stringify(rows)), pageCount: 1 };
  } catch (error) {
    if (error instanceof ConnectorError) throw error;
    throw new ConnectorError("MySQL connection or read-only query failed");
  } finally {
    client.destroy();
  }
}

async function fetchPostgresRows(connection: Connection, maximumRows: number, checkpoint?: Record<string, unknown>, sample = false): Promise<ConnectorResult> {
  const config = connection.config;
  const credentials = credentialsFor(connection);
  const address = databaseAddress(config, "postgres");
  await assertSafeHost(address.host);
  requireIdentifier(config.table, "Source table");
  const timeoutMs = timeoutFor(config);
  const client = new pg.Client({
    ...address,
    user: stringValue(credentials.username),
    password: stringValue(credentials.password),
    connectionTimeoutMillis: timeoutMs,
    statement_timeout: timeoutMs,
    query_timeout: timeoutMs,
    ssl: config.ssl ? { rejectUnauthorized: true } : undefined,
  });
  await client.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const incrementalColumn = requireIdentifier(config.incrementalColumn, "Incremental column", true);
    const incremental = incrementalColumn && checkpoint?.value !== undefined;
    const where = incremental ? ` WHERE "${incrementalColumn}" > $1` : "";
    const order = incrementalColumn ? ` ORDER BY "${incrementalColumn}"` : "";
    const result = await client.query(
      `SELECT ${selectedColumns(config, "postgres")} FROM ${tableName(config, "postgres")}${where}${order} LIMIT ${sample ? maximumRows : maximumRows + 1}`,
      incremental ? [checkpoint!.value] : [],
    );
    if (!sample && result.rows.length > maximumRows) throw new ConnectorError("PostgreSQL result exceeds the configured row limit");
    await client.query("ROLLBACK");
    const rows = normalizeRows(result.rows);
    return { rows, byteCount: Buffer.byteLength(JSON.stringify(rows)), pageCount: 1 };
  } catch (error) {
    if (error instanceof ConnectorError) throw error;
    throw new ConnectorError("PostgreSQL connection or read-only query failed");
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function fetchRows(connection: Connection, maximumRows: number, checkpoint?: Record<string, unknown>, sample = false) {
  validateConnectorConfiguration(connection.type, connection.config);
  if (["rest_api", "json", "csv"].includes(connection.type)) return fetchRestRows(connection, maximumRows, checkpoint);
  if (connection.type === "mysql") return fetchMysqlRows(connection, maximumRows, checkpoint, sample);
  if (connection.type === "postgres") return fetchPostgresRows(connection, maximumRows, checkpoint, sample);
  throw new ConnectorError(`${connection.type} ingestion is not implemented; configure REST, JSON, CSV, MySQL, or PostgreSQL`);
}

async function discoverSql(connection: Connection) {
  const config = connection.config;
  const credentials = credentialsFor(connection);
  const type = connection.type as "mysql" | "postgres";
  const address = databaseAddress(config, type);
  await assertSafeHost(address.host);
  const schema = stringValue(config.schema, type === "mysql" ? address.database : "public");
  const timeoutMs = timeoutFor(config);
  if (type === "mysql") {
    const client = await mysql.createConnection({
      ...address, user: stringValue(credentials.username), password: stringValue(credentials.password),
      connectTimeout: timeoutMs, multipleStatements: false, ssl: config.ssl ? { rejectUnauthorized: true } : undefined,
    });
    try {
      const [tableResult] = await client.query(
        "SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME LIMIT 100",
        [schema],
      );
      const [columnResult] = await client.query(
        "SELECT COLUMN_NAME AS name, DATA_TYPE AS type, IS_NULLABLE AS nullable FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION LIMIT 200",
        [schema, stringValue(config.table)],
      );
      return { tables: tableResult, columns: columnResult };
    } catch { throw new ConnectorError("MySQL schema discovery failed"); }
    finally { client.destroy(); }
  }
  const client = new pg.Client({
    ...address, user: stringValue(credentials.username), password: stringValue(credentials.password),
    connectionTimeoutMillis: timeoutMs, statement_timeout: timeoutMs, query_timeout: timeoutMs,
    ssl: config.ssl ? { rejectUnauthorized: true } : undefined,
  });
  await client.connect();
  try {
    const tables = await client.query(
      "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = $1 ORDER BY table_name LIMIT 100",
      [schema],
    );
    const columns = await client.query(
      "SELECT column_name AS name, data_type AS type, is_nullable AS nullable FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position LIMIT 200",
      [schema, stringValue(config.table)],
    );
    return { tables: tables.rows, columns: columns.rows };
  } catch { throw new ConnectorError("PostgreSQL schema discovery failed"); }
  finally { await client.end().catch(() => undefined); }
}

export async function testConnectorConnection(connection: Connection) {
  const started = Date.now();
  try {
    const result = await fetchRows(connection, 1, undefined, true);
    const discovery = ["mysql", "postgres"].includes(connection.type) ? await discoverSql(connection) : null;
    const columns = Object.keys(result.rows[0] || {});
    await getDb().update(dataConnections).set({ lastValidatedAt: new Date(), lastSyncError: null })
      .where(eq(dataConnections.id, connection.id));
    return {
      success: true as const,
      message: `${connection.name} validated successfully with a bounded read-only request.`,
      durationMs: Date.now() - started,
      sampleRowCount: result.rows.length,
      columns,
      discovery,
    };
  } catch (error) {
    const message = error instanceof ConnectorError ? error.message : "Connection validation failed";
    await getDb().update(dataConnections).set({ lastSyncError: message }).where(eq(dataConnections.id, connection.id));
    return { success: false as const, message, durationMs: Date.now() - started };
  }
}

function schemaFor(rows: Row[]) {
  const schema: Record<string, { type: string; nullable: boolean }> = {};
  for (const row of rows.slice(0, 100)) {
    for (const [key, value] of Object.entries(row)) {
      const type = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
      const existing = schema[key];
      schema[key] = {
        type: existing && existing.type !== type ? (existing.type === "null" ? type : "mixed") : type,
        nullable: Boolean(existing?.nullable || value === null),
      };
    }
  }
  return schema;
}

function schemaDrift(previous: Record<string, unknown> | null, next: ReturnType<typeof schemaFor>) {
  if (!previous) return { added: Object.keys(next), removed: [], changed: [] };
  const added = Object.keys(next).filter((key) => !(key in previous));
  const removed = Object.keys(previous).filter((key) => !(key in next));
  const changed = Object.keys(next).filter((key) => {
    const before = previous[key] as { type?: string } | undefined;
    return before && before.type !== next[key]?.type;
  });
  return { added, removed, changed };
}

function checkpointFor(connection: Connection, rows: Row[], restCursor?: string) {
  const config = connection.config;
  const path = stringValue(config.incrementalColumn) || stringValue(config.incrementalValuePath);
  if (!path && !restCursor) return null;
  const last = rows.at(-1);
  const value = last ? pathValue(last, path) : undefined;
  return {
    ...(value !== undefined && value !== null ? { value: normalizeValue(value) } : {}),
    ...(restCursor ? { cursor: restCursor } : {}),
    capturedAt: new Date().toISOString(),
  };
}

export async function queueConnectorIngestion(input: {
  connection: Connection;
  dataset: Dataset;
  mode: "full" | "incremental";
  trigger: "manual" | "scheduled" | "retry";
  requestedBy?: string | null;
  idempotencyKey?: string;
  runAt?: Date;
}) {
  const { connection, dataset } = input;
  if (connection.organizationId !== dataset.organizationId || connection.workspaceId !== dataset.workspaceId ||
      connection.id !== dataset.sourceId || !connection.isActive || dataset.status === "archived") {
    throw new ConnectorError("Connection and dataset must be active in the same workspace");
  }
  if (input.mode === "incremental" && !stringValue(connection.config.incrementalColumn) && !stringValue(connection.config.incrementalParam)) {
    throw new ConnectorError("Incremental refresh requires an incremental column or REST parameter");
  }
  validateConnectorConfiguration(connection.type, connection.config);
  const idempotencyKey = input.idempotencyKey || `connector-manual:${connection.id}:${dataset.id}:${randomToken(12)}`;
  const db = getDb();
  const [existing] = await db.select().from(connectorIngestions).where(eq(connectorIngestions.idempotencyKey, idempotencyKey)).limit(1);
  if (existing) return { ingestion: existing, created: false };
  const ingestionId = createId();
  const jobId = createId();
  try {
    await db.transaction(async (tx) => {
      await tx.insert(connectorIngestions).values({
        id: ingestionId,
        connectionId: connection.id,
        datasetId: dataset.id,
        jobId,
        organizationId: connection.organizationId,
        workspaceId: connection.workspaceId,
        requestedBy: input.requestedBy,
        trigger: input.trigger,
        mode: input.mode,
        idempotencyKey,
      });
      await tx.insert(backgroundJobs).values({
        id: jobId,
        type: "connector.ingest",
        payload: { ingestionId },
        organizationId: connection.organizationId,
        workspaceId: connection.workspaceId,
        idempotencyKey: `job:${idempotencyKey}`,
        runAt: input.runAt ?? new Date(),
        maxAttempts: 4,
        createdBy: input.requestedBy,
      });
      await tx.update(dataConnections).set({ lastSyncStatus: "pending", lastSyncError: null })
        .where(eq(dataConnections.id, connection.id));
    });
  } catch (error) {
    const [duplicate] = await db.select().from(connectorIngestions).where(eq(connectorIngestions.idempotencyKey, idempotencyKey)).limit(1);
    if (duplicate) return { ingestion: duplicate, created: false };
    throw error;
  }
  const [ingestion] = await db.select().from(connectorIngestions).where(eq(connectorIngestions.id, ingestionId)).limit(1);
  return { ingestion, created: true };
}

async function previousCheckpoint(connectionId: string, datasetId: string, beforeId: string) {
  const rows = await getDb().select().from(connectorIngestions).where(and(
    eq(connectorIngestions.connectionId, connectionId),
    eq(connectorIngestions.datasetId, datasetId),
    eq(connectorIngestions.status, "succeeded"),
  )).orderBy(desc(connectorIngestions.completedAt)).limit(10);
  return rows.find((row) => row.id !== beforeId && row.checkpoint)?.checkpoint;
}

export async function executeConnectorIngestion(job: Job) {
  const ingestionId = String(job.payload.ingestionId || "");
  const db = getDb();
  const [ingestion] = await db.select().from(connectorIngestions).where(eq(connectorIngestions.id, ingestionId)).limit(1);
  if (!ingestion) throw new ConnectorError("Connector ingestion not found");
  const [[connection], [dataset]] = await Promise.all([
    db.select().from(dataConnections).where(eq(dataConnections.id, ingestion.connectionId)).limit(1),
    db.select().from(datasets).where(eq(datasets.id, ingestion.datasetId)).limit(1),
  ]);
  if (!connection || !dataset || connection.organizationId !== job.organizationId || dataset.organizationId !== job.organizationId) {
    throw new ConnectorError("Connector ingestion tenant or source is invalid");
  }
  const startedAt = new Date();
  await db.update(connectorIngestions).set({ status: "running", startedAt, error: null })
    .where(eq(connectorIngestions.id, ingestionId));
  try {
    const checkpoint = ingestion.mode === "incremental"
      ? await previousCheckpoint(connection.id, dataset.id, ingestionId)
      : undefined;
    const result = await fetchRows(connection, MAX_ROWS, checkpoint ?? undefined);
    let rows = result.rows;
    if (ingestion.mode === "incremental" && dataset.currentSnapshotId) {
      const previousRows = await db.select().from(datasetRows).where(eq(datasetRows.snapshotId, dataset.currentSnapshotId))
        .orderBy(datasetRows.rowIndex).limit(MAX_DATASET_ROWS);
      const combined = previousRows.map((row) => row.data);
      const keyPath = stringValue(connection.config.recordKeyPath) || stringValue(connection.config.incrementalColumn);
      if (keyPath) {
        const positions = new Map(combined.map((row, index) => [JSON.stringify(pathValue(row, keyPath)), index]));
        for (const row of rows) {
          const key = JSON.stringify(pathValue(row, keyPath));
          const position = positions.get(key);
          if (position === undefined) { positions.set(key, combined.length); combined.push(row); }
          else combined[position] = row;
        }
      } else combined.push(...rows);
      rows = combined.slice(0, MAX_DATASET_ROWS);
    }
    const schema = schemaFor(rows);
    const [currentSnapshot] = dataset.currentSnapshotId
      ? await db.select().from(datasetSnapshots).where(eq(datasetSnapshots.id, dataset.currentSnapshotId)).limit(1)
      : [null];
    const drift = schemaDrift(currentSnapshot?.schema || null, schema);
    const snapshotId = createId();
    const checksum = createHash("sha256").update(JSON.stringify(rows)).digest("hex");
    const durationMs = Date.now() - startedAt.getTime();
    const nextCheckpoint = checkpointFor(connection, result.rows);
    await db.transaction(async (tx) => {
      await tx.insert(datasetSnapshots).values({
        id: snapshotId,
        datasetId: dataset.id,
        ingestionId,
        organizationId: dataset.organizationId,
        version: dataset.version + 1,
        mode: ingestion.mode,
        rowCount: rows.length,
        columnCount: Object.keys(schema).length,
        schema,
        checksum,
      });
      for (let offset = 0; offset < rows.length; offset += 250) {
        await tx.insert(datasetRows).values(rows.slice(offset, offset + 250).map((data, index) => ({
          id: createId(), snapshotId, datasetId: dataset.id, organizationId: dataset.organizationId,
          rowIndex: offset + index, data,
        })));
      }
      await tx.update(datasets).set({
        currentSnapshotId: snapshotId,
        version: dataset.version + 1,
        rowCount: rows.length,
        columnCount: Object.keys(schema).length,
        schema,
        status: "active",
      }).where(eq(datasets.id, dataset.id));
      await tx.update(connectorIngestions).set({
        status: "succeeded", snapshotId, rowCount: rows.length, columnCount: Object.keys(schema).length,
        byteCount: result.byteCount, pageCount: result.pageCount, durationMs,
        checkpoint: nextCheckpoint, schema, schemaDrift: drift, completedAt: new Date(), error: null,
      }).where(eq(connectorIngestions.id, ingestionId));
      await tx.update(dataConnections).set({
        lastSyncAt: new Date(), lastSyncStatus: "success", lastSyncError: null,
        lastSyncRowCount: rows.length, lastSyncDurationMs: durationMs, consecutiveFailures: 0,
      }).where(eq(dataConnections.id, connection.id));
    });
    return { ingestionId, snapshotId, rowCount: rows.length, pageCount: result.pageCount, schemaDrift: drift };
  } catch (error) {
    const message = error instanceof ConnectorError ? error.message : "Connector ingestion failed";
    const durationMs = Date.now() - startedAt.getTime();
    await db.update(connectorIngestions).set({
      status: "failed", durationMs, completedAt: new Date(), error: message,
    }).where(eq(connectorIngestions.id, ingestionId));
    await db.update(dataConnections).set({
      lastSyncAt: new Date(), lastSyncStatus: "failed", lastSyncError: message,
      lastSyncDurationMs: durationMs, consecutiveFailures: connection.consecutiveFailures + 1,
    }).where(eq(dataConnections.id, connection.id));
    if (!dataset.currentSnapshotId) {
      await db.update(datasets).set({ status: "error" }).where(eq(datasets.id, dataset.id));
    }
    throw new ConnectorError(message);
  }
}

export async function scheduleDueConnectors(now = new Date()) {
  const db = getDb();
  const scheduled = await db.select().from(dataConnections).where(and(
    eq(dataConnections.isActive, true), eq(dataConnections.refreshEnabled, true),
  ));
  for (const connection of scheduled) {
    if (!connection.refreshSchedule) continue;
    let scheduledFor: Date;
    try { scheduledFor = CronExpressionParser.parse(connection.refreshSchedule, { currentDate: now }).prev().toDate(); }
    catch { continue; }
    const targets = await db.select().from(datasets).where(and(
      eq(datasets.sourceId, connection.id), eq(datasets.organizationId, connection.organizationId),
    ));
    for (const dataset of targets.filter((item) => item.status !== "archived")) {
      const mode = stringValue(connection.config.refreshMode, "full") === "incremental" ? "incremental" : "full";
      await queueConnectorIngestion({
        connection, dataset, mode, trigger: "scheduled", requestedBy: connection.createdBy,
        idempotencyKey: `connector-schedule:${connection.id}:${dataset.id}:${scheduledFor.toISOString()}`,
      });
    }
  }
}
