# NexusOS Next Steps

Priorities are ordered by production risk and external dependencies.

## Completed Local Foundation

- Isolated MariaDB migration/seed and all 56 automated tests.
- Database-backed shared notification outbox with two-process delivery, reconnect replay, retention pruning, and user/tenant isolation.
- Signed CSRF protection for cookie mutations.
- Real REST/JSON/CSV and read-only MySQL ingestion with encrypted credentials, validation, pagination, timeouts, snapshots, incremental checkpoints, schema drift, schedules, monitoring, previews, and tenant isolation.
- Durable workflow jobs with atomic claims, idempotency, cron scheduling, retries, dead letters, stale-lease recovery, cancellation, and per-step execution state.
- TOTP MFA, recovery codes, email verification, password recovery, and reset-session revocation using a tested local email transport.
- Live authentication, session, organization/workspace, and two-tenant business acceptance.
- Real-data UI flows for ERP, finance, BI, ETL, HR, workflows, notifications, AI conversations, connections, datasets, and authorized admin.
- Seventy-two authenticated browser accessibility/responsive states.
- Standalone production bundle, credential scan, zero-vulnerability audit, and limited paced production smoke.

These results apply to the disposable local environment only.

## 1. Test SendGrid Delivery

1. Configure a server-only SendGrid credential and verified sender only in the authorized environment.
2. Send test, invitation, and alert messages; verify SendGrid acceptance and recipient delivery.
3. Confirm failures and missing configuration remain distinct from `sent` and that credentials never reach logs or frontend artifacts.

## 2. Harden Production Security

1. Add and test file-ingestion size limits, malicious-input handling, and decompression/resource ceilings.
2. Evaluate database row-level security as defense in depth alongside the verified application-level tenant checks.
3. Expand authorization tests for every future router and direct resource lookup.
4. Enable verified-email enforcement in the production environment after SendGrid acceptance is configured.

## 3. Expand Connector and Dataset Coverage

1. Run live PostgreSQL acceptance with a disposable server, then add genuine provider implementations and tests for the remaining database, object-store, sheet, file, and webhook types.
2. Add retained snapshot pruning and configurable dataset retention policies without destructive migration recovery.
3. Expand dataset sharing, permissions, lineage, quality scoring, and secure export controls.
4. Measure ETL memory/time ceilings with large datasets and move long executions to bounded background workers.

## 4. Prepare Multi-Instance Infrastructure

1. Validate SSE reconnect behavior through the production load balancer, proxy idle timeouts, and high connection counts; the shared database outbox already passes local two-process acceptance.
2. Validate managed database pooling, connection limits, migrations, and failover behavior.
3. Configure HTTPS, proxy-aware rate limiting, log retention, metrics, alerts, and secret management.
4. Automate backups and perform timed restore drills with documented recovery objectives.
5. Reconnect behavior and multi-instance notification delivery need explicit browser/API acceptance.

## 5. Expand Quality and Performance Coverage

1. Run long-duration soak and realistic concurrent production-like load with error budgets and accepted latency targets.
2. Test additional browsers and assistive technologies, dynamic validation errors, long content, and every dialog state.
3. Exercise authorized AI provider behavior, quota exhaustion, latency, and response-quality evaluation without executing model-authored SQL.
4. Evaluate Recharts 3 and current ESLint upgrades with visual and tooling regression tests.
5. Measure route-level loading before further bundle optimization.

## 6. Delivery Discipline

1. Keep `.env` and all credentials out of version control and deployment bundles.
2. Preserve the reviewed-migration workflow; never drop tables or use destructive/forced migration recovery.
3. Initialize or restore Git metadata only through the authorized project path; never force-push.
4. Save a website version only through the correct project identity, and distinguish version saving from public publishing.
5. Upd