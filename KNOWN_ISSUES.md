# NexusOS Known Issues

Last reviewed: 2026-12-31

## External Blockers

1. **SendGrid not configured** — No authorized API key or verified sender is available. The local file transport passes, but actual SendGrid acceptance and recipient delivery remain unverified and must not be inferred from local `sent` states.
2. **Production-like infrastructure unavailable** — Local two-process SSE passes, but HTTPS behavior, managed database pooling, backup recovery, load-balancer/failover behavior, and production-scale performance have not been validated.
3. **Production data acceptance is separate** — Local migration and disposable-data tests pass, but no claim is made about an actual production database, existing-data preservation, or restore readiness.

## High Priority

4. **Shared SSE production scale is unmeasured** — Two-process database-outbox delivery and replay pass locally. Load-balancer sticky-session requirements, high connection counts, database polling load, proxy timeouts, and failover remain unverified.
5. **Connector coverage is bounded** — REST/JSON/CSV over HTTP and read-only MySQL pass locally; PostgreSQL is implemented but has no live server acceptance in this workspace. MSSQL, MongoDB, SQLite, Snowflake, BigQuery, Redshift, object stores, Google Sheets, webhooks, XML, Excel, and Parquet still require genuine provider implementations and tests. Simulation remains a separate no-action mode.
6. **External account-email delivery is unverified** — MFA, verification, and recovery pass locally with the file transport. SendGrid-dependent production delivery remains blocked until configured and tested.
7. **Database authorization is application-enforced** — Live two-tenant tests pass, but database row-level security is not present as an additional defense layer.

## Verification Boundaries

9. **Local load results are not capacity certification** — The paced production smoke returned only successful responses below the rate limit. Sustained concurrency, long soak, managed pool behavior, and failover remain untested.
10. **Browser coverage is broad but not exhaustive** — All 72 sampled authenticated states pass. Unusual record lengths, every validation error, every dialog on every route, assistive-technology testing, and all browser engines still require additional coverage.
11. **Large-data behavior remains open** — ETL joins/unions and real execution pass on operational fixtures, but very large datasets, memory ceilings, and long-running jobs have not been measured.
12. **External AI acceptance was not exercised in the browser pass** — Conversation persistence and tenant isolation pass; provider latency, quota exhaustion, and response quality require separately authorized tests.

## Medium Priority

13. **Chart and landing chunks remain substantial** — Route splitting reduced the entry bundle to about 432 kB, but the landing, Recharts, BI, and ETL chunks warrant further optimization where usage data justifies it.
14. **Recharts 2 is deprecated upstream** — The current version builds and audits cleanly, but Recharts 3 migration should be planned and regression-tested.
15. **File-ingestion hardening needs live review** — Browser spreadsheet parsing is lazy-loaded and `.xls` support is explicitly excluded, but upload limits, malicious-workbook cases, and very large-file behavior still need explicit tests.
16. **Backup and disaster recovery are not automated** — Restore procedures and recovery objectives have not been tested.

## Delivery Constraints

18. **GitHub credentials remain session-scoped** — Baseline, CSRF, identity, and durable-automation commits were pushed and verified on remote `main`. Future pushes still require an authorized credential. Never force-push.
19. **No publish has occurred** — Local verification does not mean the application is publicly deployed or published.

## Resolved in This Continuation

- Established a disposable MariaDB test environment, applied a reviewed 59-table migration, and seeded non-production fixtures.
- Enabled all previously skipped API integration tests; combined suite is now 36 passed and 0 skipped.
- Completed live registration/login/logout/session and adversarial two-tenant acceptance.
- Repaired central organization-input authorization and direct-ID tenant checks across business routers.
- Fixed misleading foreign-notification success and unverified connector-success behavior.
- Fixed five frontend forms that submitted organization IDs as workspace IDs.
- Completed real-data browser flows for ERP, finance, BI, ETL, HR, workflows, notifications, AI conversations, connections, datasets, and authorized administration.
- Completed 52 user-route and 20 authorized-admin accessibility/responsive states with zero axe violations.
- Fixed clipped mobile actions, keyboard-inaccessible scroll regions, unnamed controls, and light/dark contrast failures.
- Verified the standalone production bundle without `node_modules`, including all 36 tests and a credential scan.
- Replaced misleading burst-throughput observations with a paced production smoke below the rate limit.
- Added signed CSRF protection and live rejection/acceptance coverage for cookie mutations.
- Completed local MFA, email verification, password recovery, recovery codes, and reset-session revocation.
- Added durable workflow jobs, real notification/task actions, cron schedules, idempotency, retries, dead letters, stale-lease recovery, cancellation, and per-step state.
- Added real REST/JSON/CSV and read-only MySQL ingestion, encrypted credentials, snapshots, incremental checkpoints, schedules, monitoring, previews, and schema drift, with five connector browser states passing.
- Added transactional shared SSE outbox delivery, numeric reconnect replay, retention pruning, and two-process user/tenant isolation; combined suite is now 56 passed and 0 skipped.
