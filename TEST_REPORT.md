# NexusOS Test Report

Verification timestamp: 2026-12-31 11:25 +0800

## Release-Candidate Checks

| Check | Result | Evidence / scope |
| --- | --- | --- |
| TypeScript | PASS | `npm run check` passed for frontend and server projects. |
| ESLint | PASS | `npm run lint` completed with zero findings. |
| Combined automated tests | PASS | **56 passed, 0 skipped** across ten files, with live integration enabled. |
| Test database | PASS | Disposable local MariaDB; reviewed non-destructive migrations applied through the 67-user-table shared-notification schema. No production data used. |
| Multi-instance SSE | PASS (local) | Two real Node server processes shared database-backed events; cross-instance delivery, reconnect replay, and user/tenant isolation passed. |
| Production build | PASS | Vite frontend and bundled esbuild server completed successfully. |
| Standalone deploy artifact | PASS | Copied `dist/` and `package.json` without `node_modules`; server started and all 36 tests passed against it. |
| Dependency security audit | PASS | `npm audit --audit-level=low`: zero vulnerabilities. |
| Production credential scan | PASS | No configured secret values, `.env` files, private keys, or credential-bearing files found in the bundle. |
| Authenticated browser matrix | PASS | **72/72 states** with zero axe violations, overflow, clipped controls, console errors, page errors, or failed requests. |
| Local paced production smoke | PASS (limited scope) | 45/45 HTTP 200 responses in each of three scenarios, no network errors. Not production-scale certification. |

## Automated Tests — 56 Passed

### Shared multi-instance notifications — 2 passed

- A real notification created through instance A arrived on a separate production server process on instance B through the shared database outbox.
- Reconnecting with the numeric `Last-Event-ID` replayed the next persisted event once; heartbeats do not overwrite resume cursors.
- Events are scoped to the intended user and organization, with transactional outbox state verified.

### External connectors and snapshots — 6 passed

- Public-secret rejection, unsafe SQL identifier rejection, private-address and non-HTTP URL blocking.
- AES-256-GCM credential storage, credential-free list/preview responses, paginated live REST ingestion, idempotent replay, and durable snapshots.
- Incremental snapshots, schema drift, checkpoint state, and deterministic scheduled-run deduplication.
- Live read-only MariaDB ingestion and schema/table/column discovery using disposable data.
- Failed ingestion history and safe errors without credential disclosure or loss of the last good snapshot.
- HTTP 5 MiB response and timeout enforcement during connection validation.

PostgreSQL shares the constrained implementation but was not live-tested against a PostgreSQL server. Other advertised provider types remain explicitly unsupported.

### Durable jobs and workflows — 5 passed

- Duplicate manual execution keys return the original execution and real notification/task actions occur once.
- Standard five-field cron expressions validate, and deterministic scheduled-run keys suppress duplicate enqueueing.
- Failed jobs use exponential backoff, exhaust into dead letters, and support explicit recovery.
- Running jobs with expired leases return to the queue for another worker.
- Queued workflow executions can be cancelled before an action runs; foreign cancellation, retry, and step reads are denied in the tenant suite.

### Identity, MFA, and recovery — 7 passed

- Single-use email verification succeeds once and rejects replay; stored tokens are SHA-256 hashes.
- TOTP setup returns a real QR code; MFA secrets are AES-256-GCM encrypted and recovery codes are stored only as hashes.
- Password-only login to an MFA account returns a challenge without a session; valid TOTP completes login and invalid codes are rejected.
- Recovery codes work once and reject reuse.
- Unknown and known recovery requests both return HTTP 202 without account enumeration.
- Password reset rejects token replay, stores no plaintext token, revokes old sessions, rejects the old password, and supports MFA disable with the new password.
- The local file email transport accepted verification, recovery, and invitation messages; this is not SendGrid delivery evidence.

### Unit and regression — 9 passed

- BI helpers: 3 tests for aggregation, immutable filtering, and CSV handling.
- Transformation engine: 4 tests for ordered transformations, joins, unions, selection, cycle rejection, and malformed joins.
- Authentication routes: 2 tests for signed-out session probes and unauthenticated organization switching.

### Existing live API integration — 7 passed

The seven tests that were previously skipped now run against the disposable database and running API. All passed with `RUN_API_INTEGRATION=true`.

### Live authentication and session integration — 11 passed

- Duplicate registration returns 409; invalid password returns 401.
- Cookie and bearer session restoration.
- Invalid and expired bearer sessions.
- Untrusted organization/workspace headers.
- Foreign organization and workspace switching.
- Valid workspace switching.
- Logout revocation and tenant session independence.

### Live two-tenant business integration — 9 passed

Two isolated organizations and disposable users exercised authorized creation/read behavior and foreign-tenant denial across:

- Central organization input guards.
- BI dashboards and ETL pipelines.
- HR, workflows, notifications, invitations, and AI conversations.
- Products, suppliers, customers, sales orders, and purchase orders.
- Accounts and balanced journals.
- Connections and datasets.

Foreign access is accepted only when denied with 403 or 404; successful cross-tenant responses fail the suite.

## Authenticated Browser Acceptance

Axe tags: WCAG 2 A/AA and WCAG 2.1 A/AA. Tests used the real API and disposable database, not API mocks.

### Real-data interaction flows

The following passed through the visible UI:

1. Registration, automatic login, organization/workspace initialization.
2. Supplier creation.
3. Product creation.
4. Customer creation.
5. Sales-order creation, including an order with a product line.
6. Purchase-order creation, including an order with a product line.
7. Data connection and dataset creation.
8. Two finance accounts and a balanced two-line journal entry.
9. BI dashboard creation, live widget addition, and save.
10. ETL pipeline creation, real-data preview, save, and recorded execution.
11. HR department, employee, project, and task creation; accessible task movement to In Progress.
12. Workflow creation and explicitly simulated execution with a persisted completed record.
13. AI conversation creation without invoking an external model.
14. Authorized admin metrics and runtime views.
15. Admin user-detail dialog plus suspension and reactivation of a separate disposable account.

Command-palette keyboard opening/Escape, dialog focus containment and trigger-focus return, notification-center opening, non-admin route denial, and mobile navigation also passed.

### User-route matrix — 52/52 passed

Routes:

`/dashboard`, `/products`, `/suppliers`, `/customers`, `/finance`, `/orders`, `/data`, `/analytics`, `/bi`, `/transform`, `/people`, `/workflows`, `/ai-analysis`

Each route was tested at:

- Desktop: 1440 × 1000, light and dark.
- Mobile: 375 × 812, light and dark.

Every state reported zero axe violations, document/body horizontal overflow, clipped actionable controls outside intentional scroll regions, console errors, uncaught page errors, or failed HTTP responses.

### Authorized admin matrix — 20/20 passed

The `Overview`, `Users`, `Organizations`, `Audit Logs`, and `System` tabs were each tested at desktop/mobile in light/dark mode. All 20 states reported the same clean result. Non-admin access to `/admin` was separately verified to redirect to the dashboard.

### Connector interaction and responsive states — 5/5 passed

A new disposable account completed visible UI login, encrypted REST connection creation, dataset linking, connection validation, refresh queueing, successful history, and snapshot preview. Empty desktop light/dark plus populated desktop/mobile light/dark states reported zero axe violations, overflow, console errors, page errors, failed requests, or credential exposure.

### Repairs validated by the final sweeps

- Correct workspace IDs in five creation forms.
- Accessible names for icon-only buttons, period inputs, progress bars, and admin controls.
- Light/dark contrast corrections.
- Keyboard-focusable scrollable tables and log regions.
- Responsive action groups and scrollable mobile tabs.

## Standalone Production Verification

- `dist/boot.js` started on port 3000 from a directory containing only the build output and `package.json`.
- No `node_modules` directory was present.
- Root and guest session endpoints returned HTTP 200.
- The complete 36-test suite passed again against this production server.
- Bundle scan found no configured credential values or credential-bearing files.

## Load and Rate-Limit Observations

An initial unthrottled burst engaged the existing 100-requests/minute/path limiter; those 429 responses were retained as rate-limit evidence and **not** reported as successful performance traffic.

A subsequent paced production check targeted 90 requests/minute/path for 30 seconds per scenario:

| Scenario | Successful responses | p50 | p95 | p99 | Network errors |
| --- | ---: | ---: | ---: | ---: | ---: |
| Static application shell | 45/45 HTTP 200 | 2.73 ms | 4.81 ms | 5.26 ms | 0 |
| Authenticated session restoration | 45/45 HTTP 200 | 6.25 ms | 14.61 ms | 26.34 ms | 0 |
| Tenant dashboard overview query | 45/45 HTTP 200 | 8.92 ms | 16.16 ms | 38.78 ms | 0 |

Environment: one local production Node process with disposable MariaDB. These short paced results are smoke observations, **not** capacity, soak, failover, or production-scale certification.

## External and Infrastructure Tests Not Run

| Test | Status | Reason |
| --- | --- | --- |
| SendGrid accepted delivery | BLOCKED | No authorized API credential or verified sender is configured. Local file-transport acceptance is not external delivery. |
| Production existing-data preservation and restore | NOT RUN | Requires the actual production database, approved backup, and recovery procedure. |
| Live PostgreSQL connector acceptance | NOT RUN | Provider code and validation exist, but no disposable PostgreSQL server has been exercised. |
| Remaining external provider acceptance | NOT IMPLEMENTED | MSSQL, MongoDB, SQLite, Snowflake, BigQuery, Redshift, object stores, Google Sheets, webhooks, XML, Excel, and Parquet still require genuine provider-specific work. |
| Production-scale load and long soak | NOT RUN | Requires production-like infrastructure and realistic sustained traffic. |
| Managed pool/failover/HTTPS/disaster recovery | NOT RUN | Requires managed infrastructure and recovery objectives. |
| External AI model acceptance in browser | NOT RUN | Conversation persistence was tested; no external model invocation was needed for this pass. |

## Conclusion

The local migration, live API, tenant-isolation, real-data browser, accessibility, responsive, standalon