import { beforeAll, describe, expect, it } from "vitest";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { generate } from "otplib";
import { and, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { emailVerifications, mfaRecoveryCodes, passwordResets, users } from "../../db/schema";

const API = "http://localhost:3000/api";
const runIntegration = process.env.RUN_API_INTEGRATION === "true";
const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const email = `identity-${runId}@example.com`;
const password = "NexusOS-Identity-Test!";
const replacementPassword = "NexusOS-Replacement-Test!";

async function json(response: Response) {
  return response.json() as Promise<Record<string, unknown>>;
}

async function post(path: string, body: unknown, token?: string) {
  return fetch(`${API}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

async function latestEmail(subject: string) {
  const directory = process.env.EMAIL_OUTBOX_DIR || "/tmp/nexusos-email-outbox";
  const files = (await readdir(directory)).filter((file) => file.endsWith(".json"));
  const messages = await Promise.all(files.map(async (file) => JSON.parse(await readFile(join(directory, file), "utf8"))));
  return messages
    .filter((message) => message.recipient === email && message.subject === subject)
    .sort((a, b) => String(b.acceptedAt).localeCompare(String(a.acceptedAt)))[0];
}

function tokenFrom(message: { text: string }, parameter: string) {
  const match = message.text.match(new RegExp(`[?&]${parameter}=([^\\s]+)`));
  expect(match).toBeTruthy();
  return decodeURIComponent(match![1]);
}

describe.skipIf(!runIntegration).sequential("identity verification, recovery, and MFA", () => {
  let verificationToken: string;
  let sessionToken: string;
  let mfaSecret: string;
  let recoveryCodes: string[];
  let resetToken: string;

  beforeAll(async () => {
    const response = await post("/auth/register", {
      email,
      password,
      name: "Identity Test",
      organizationName: `Identity ${runId}`,
    });
    expect(response.status).toBe(201);
    const message = await latestEmail("Verify your NexusOS email address");
    expect(message).toBeTruthy();
    verificationToken = tokenFrom(message, "token");
  });

  it("verifies email with a single-use token", async () => {
    const verified = await post("/auth/verify-email", { token: verificationToken });
    expect(verified.status).toBe(200);
    const replay = await post("/auth/verify-email", { token: verificationToken });
    expect(replay.status).toBe(400);
  });

  it("stores verification tokens hashed and MFA secrets encrypted", async () => {
    const pool = mysql.createPool(process.env.DATABASE_URL!);
    try {
      const db = drizzle(pool);
      const [verification] = await db.select().from(emailVerifications).where(eq(emailVerifications.token, verificationToken)).limit(1);
      expect(verification).toBeUndefined();
      const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      expect(user.emailVerified).toBe(true);
    } finally {
      await pool.end();
    }
  });

  it("sets up and enables TOTP with one-time recovery codes", async () => {
    const login = await post("/auth/login", { email, password });
    expect(login.status).toBe(200);
    const loginBody = await json(login);
    sessionToken = (loginBody.session as { token: string }).token;

    const setup = await post("/auth/mfa/setup", {}, sessionToken);
    expect(setup.status).toBe(200);
    const setupBody = await json(setup);
    mfaSecret = setupBody.secret as string;
    expect(setupBody.qrCode).toMatch(/^data:image\/png;base64,/);

    const enable = await post("/auth/mfa/enable", { code: (await generate({ secret: mfaSecret })) }, sessionToken);
    expect(enable.status).toBe(200);
    recoveryCodes = (await json(enable)).recoveryCodes as string[];
    expect(recoveryCodes).toHaveLength(10);

    const pool = mysql.createPool(process.env.DATABASE_URL!);
    try {
      const db = drizzle(pool);
      const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      expect(user.mfaSecret).not.toBe(mfaSecret);
      expect(user.mfaSecret).toMatch(/^v1\./);
      const codes = await db.select().from(mfaRecoveryCodes).where(and(eq(mfaRecoveryCodes.userId, user.id), isNull(mfaRecoveryCodes.usedAt)));
      expect(codes).toHaveLength(10);
      expect(codes.some((entry) => recoveryCodes.includes(entry.codeHash))).toBe(false);
    } finally {
      await pool.end();
    }
  });

  it("requires MFA after password authentication and accepts TOTP", async () => {
    const login = await post("/auth/login", { email, password });
    expect(login.status).toBe(202);
    const challenge = await json(login);
    expect(challenge.mfaRequired).toBe(true);
    expect(challenge.session).toBeUndefined();

    const rejected = await post("/auth/mfa/login", { challengeToken: challenge.challengeToken, code: "000000" });
    expect(rejected.status).toBe(401);
    const completed = await post("/auth/mfa/login", {
      challengeToken: challenge.challengeToken,
      code: await generate({ secret: mfaSecret }),
    });
    expect(completed.status).toBe(200);
    sessionToken = ((await json(completed)).session as { token: string }).token;
  });

  it("accepts each recovery code once", async () => {
    const firstLogin = await post("/auth/login", { email, password });
    const firstChallenge = await json(firstLogin);
    const recovered = await post("/auth/mfa/login", { challengeToken: firstChallenge.challengeToken, code: recoveryCodes[0] });
    expect(recovered.status).toBe(200);

    const secondLogin = await post("/auth/login", { email, password });
    const secondChallenge = await json(secondLogin);
    const replay = await post("/auth/mfa/login", { challengeToken: secondChallenge.challengeToken, code: recoveryCodes[0] });
    expect(replay.status).toBe(401);
  });

  it("sends recovery without account enumeration and resets with a single-use link", async () => {
    const unknown = await post("/auth/forgot-password", { email: `unknown-${runId}@example.com` });
    expect(unknown.status).toBe(202);
    const requested = await post("/auth/forgot-password", { email });
    expect(requested.status).toBe(202);
    const message = await latestEmail("Reset your NexusOS password");
    resetToken = tokenFrom(message, "token");

    const reset = await post("/auth/reset-password", { token: resetToken, password: replacementPassword });
    expect(reset.status).toBe(200);
    const replay = await post("/auth/reset-password", { token: resetToken, password: replacementPassword });
    expect(replay.status).toBe(400);

    const pool = mysql.createPool(process.env.DATABASE_URL!);
    try {
      const db = drizzle(pool);
      const [stored] = await db.select().from(passwordResets).where(eq(passwordResets.token, resetToken)).limit(1);
      expect(stored).toBeUndefined();
    } finally {
      await pool.end();
    }
  });

  it("revokes old sessions and supports disabling MFA with the new password", async () => {
    const oldSession = await fetch(`${API}/auth/me`, { headers: { Authorization: `Bearer ${sessionToken}` } });
    expect((await json(oldSession)).user).toBeNull();
    const oldPassword = await post("/auth/login", { email, password });
    expect(oldPassword.status).toBe(401);

    const login = await post("/auth/login", { email, password: replacementPassword });
    const challenge = await json(login);
    const completed = await post("/auth/mfa/login", {
      challengeToken: challenge.challengeToken,
      code: await generate({ secret: mfaSecret }),
    });
    const newSession = ((await json(completed)).session as { token: string }).token;
    const disabled = await post("/auth/mfa/disable", {
      password: replacementPassword,
      code: await generate({ secret: mfaSecret }),
    }, newSession);
    expect(disabled.status).toBe(200);

    const ordinaryLogin = await post("/auth/login", { email, password: replacementPassword });
    expect(ordinaryLogin.status).toBe(200);
  });
});
