# NexusOS Changelog

## Unreleased — 2026-12-31

### Added

- Signed double-submit CSRF protection with same-origin validation for cookie-authenticated mutations.
- Email verification and password recovery with hashed, expiring, single-use tokens and generic account-recovery responses.
- TOTP MFA enrollment, encrypted secrets, QR setup, five-minute login challenges, attempt limits, and ten one-time recovery codes.
- Security settings, verification, forgot-password, reset-password, and MFA login interfaces.
- Local file email transport for authorized non-production verification; SendGrid remains an independent external acceptance boundary.
- Non-destructive migration for MFA challenges, recovery codes, verification indexes, and auth email categories.
- Seven live identity tests and five durable-automation tests; the combined suite now has 48 passing tests with zero skipped.
- MySQL-backed background jobs with atomic `FOR UPDATE SKIP LOCKED` claims, idempotency keys, bounded attempts, exponential backoff, dead letters, and stale-lease recovery.
- Persistent workflow and per-step execution state, deterministic cron schedules, cancellation, manual retry, and organization-scoped job history.
- Real transactional notification and project-task workflow actions; simulation remains a separate no-action mode.
- Non-destructive queue migration expanding the disposable schema to 63 tables.
- Real REST/JSON/CSV and constrained read-only MySQL/PostgreSQL connectors with encrypted credentials, schema discovery, private-network/SSRF controls, pagination, response/row/timeout limits, and safe errors.
- Durable connector ingestion with idempotency, scheduled refresh, incremental checkpoints, schema-drift detection, failure monitoring, and preserved last-good snapshots.
- Dataset snapshot versions, persistent rows, tenant-scoped previews, refresh history, schedule controls, and connection monitoring UI.
- Six connector tests, expanded tenant-denial checks, and five authenticated connector browser states.
- Non-destructive connector migration expanding the disposable schema to 66 tables.
- Transactional notification outbox for shared multi-instance SSE, local deduplication, numeric reconnect cursors, replay, and seven-day event pruning.
- Two real-process integration tests covering cross-instance delivery, reconnect replay, and cross-user/tenant isolation; combined suite now has 56 passing tests.
- MariaDB-compatible unsigned bigint outbox migration expanding the application schema to 67 tables.

### Verified

- TypeScript, ESLint, production build, and dependency audit pass.
- CSRF rejection/acceptance, token replay rejection, MFA login, recovery-code replay rejection, encrypted/hash-only storage, and reset-session revocation pass against disposable MariaDB.
- Durable idempotency, cron deduplication, backoff/dead-letter recovery, stale leases, cancellation, real one-time actions, and foreign-tenant execution denial pass against disposable MariaDB.
- Live REST pagination, encrypted credentials, incremental snapshots, MariaDB reads/discovery, scheduling, failure history, resource limits, and new-route tenant denial pass; combined suite is 54 passed and 0 skipped.
- Authenticated connector create/test/refresh/history/preview flows and five desktop/mobile light/dark states pass with zero axe violations, overflow, runtime errors, failed requests, or credential exposure.
- Two real server processes pass shared SSE delivery, numeric reconnect replay, and cross-user/tenant isolation; the full suite is 56 passed and 0 skipped.
- TypeScript, ESLint, production build, and the zero-vulnerability dependency audit pass after durable automation and connectors.
- Local baseline, CSRF, identity, and durable-automation commits were created after staged secret scans. GitHub `main` was pushed and independently verified at commit `6502790`.

## Unreleased — 2026-12-28

### Added

- Basic PWA support with a manifest, application icons, production service-worker registration, and an offline application shell.
- Two authentication regression tests covering guest session probes and protected mutations.
- Real persisted workflow execution records in the workflow detail dialog, including loading and empty states.
- Organization and workspace authorization on workflow list, detail, create, update, execute, and history operations.
- Production HTTP listener for the bundled Hono server.

### Changed

- Split every page into a lazy-loaded route and separated React/query vendor chunks.
- Reduced the primary frontend entry from approximately 2,080.30 kB to 432.00 kB; BI, ETL, landing, and chart modules load on demand.
- Bundled backend dependencies into `dist/boot.js` so the production artifact runs without `node_modules`.
- Replaced ExcelJS with lazy-loaded `read-excel-file/browser` and removed unsupported legacy `.xls` acceptance.
- Updated Hono-related dependency resolution and esbuild; final dependency audit reports zero vulnerabilities.
- Guest `/api/auth/me` now returns a signed-out HTTP 200 payload, while protected endpoints remain protected.
- Workflow runs are explicitly labeled as simulations; no external actions are claimed or performed.

### Fixed

- Session restoration now uses `/api/auth/me` and authenticates only when a user exists.
- Landing audit-feed timestamp contrast and pipeline-chart accessible names.
- People/Projects accessible status labels, contrast, mobile tabs, and mobile task-delete target sizing.
- SplitText rendering, ref handling, and associated type/lint failures.
- React hook dependency and initialization issues across reviewed components.
- Admin responses no longer expose password hashes, MFA secrets, session tokens, or refresh tokens.
- AI conversation ownership and organization checks prevent cross-user/cross-tenant reads and writes.
- Super-admin assignment can no longer be granted to the public demo account through `SUPER_ADMIN_EMAIL`.
- Hard-coded workflow execution presentation has been removed.
- Production server entry now listens on port 3000 instead of only exporting the Hono app.

### Verified

- Final clean `npm ci` passed.
- TypeScript and ESLint passed with zero findings.
- Nine active tests passed; seven database integration tests remain explicitly skipped.
- Production frontend and self-contained server builds passed.
- Standalone production artifact passed without installed dependencies.
- Twelve production public-page viewport audits passed with zero axe violations, overflow, console errors, or page errors.
- Five production People/Projects states passed with zero axe violations and overflow using authenticated API mocks.
- Offline shell rendered successfully; zero API responses were cached.
- Production artifact credential scan found zero credential-bearing files.
- Final npm audit reported zero vulnerabilities.

### Still Blocked or Open

- Live MySQL migration, data preservation, seed execution, and database-backed CRUD verification.
- SendGrid delivery acceptance; no credentials or verified sender are configured.
- Comprehensive older-router tenant review and adversarial cross-tenant tests.
- Multi-instance notification delivery.
- Real workflow connectors and durable background execution.
- Application-wide authenticated WCAG coverage and production-scale load/soak testing.
- Git commit/push and public publishing have not occurred.
