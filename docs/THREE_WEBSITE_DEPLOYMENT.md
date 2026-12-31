# NEXUSOS — Three-Website Hosting and Deployment

This configuration is limited to hosting and essential integration. It does not change business logic or the existing marketing website.

## Website map

| Website | Hosting | Intended URL | Status |
| --- | --- | --- | --- |
| Existing public website | GitHub Pages | https://saloni-1919.github.io/nexusos/ | Existing; untouched by this configuration |
| Super-admin panel | Render Static Site | `https://nexusos-admin-saloni.onrender.com/` | Pending account creation and hosted verification |
| Customer application | Render Static Site | `https://nexusos-app-saloni.onrender.com/` | Pending account creation and hosted verification |

Infrastructure, not additional user-facing websites:

- One Node/Hono API: `nexusos-api-saloni` on Render's free web-service plan.
- One MySQL-compatible TiDB Cloud Starter database with a spending limit of **0**.
- The admin and customer static sites proxy `/api/*` to the same API with Render rewrite rules. Browser requests remain same-origin, preserving the existing cookie and CSRF design.

Render may adjust a provider-assigned hostname if a requested name is unavailable. Use the actual hostnames shown in the Render dashboard. If the API hostname differs, update both `/api/*` rewrite destinations in `render.yaml` before deploying the static sites.

## Build surfaces

- Default `npm run build`: preserves the full existing application and marketing build.
- `npm run build:admin`: emits only the administrator application to `dist/admin`.
- `npm run build:customer`: emits the customer application without the super-admin route to `dist/customer`.
- The admin surface does not expose public registration. Create the administrator account through the customer application, then sign in through the admin website.
- Backend authorization remains authoritative. Hiding routes is not treated as a security boundary.

## Required accounts

1. GitHub access to `saloni-1919/nexusos`.
2. A Render account authorized to read that repository and create one web service plus two static sites.
3. A TiDB Cloud account authorized to create one MySQL-compatible Starter instance.

No domains, paid services, paid workers, persistent disks, or paid database plans are required for this initial deployment.

## Deployment steps

### 1. Create the shared database

1. In TiDB Cloud, create a **MySQL-compatible Starter** instance.
2. Set its spending limit to **0** so usage is restricted to the free quota.
3. Create or select a database for NEXUSOS.
4. Obtain a TLS-enabled MySQL connection string.
5. Keep the connection string out of Git, frontend environment variables, screenshots, and logs.

TiDB documents a free allowance for eligible Starter instances. Quotas and current terms must be rechecked in the provider console before deployment.

### 2. Apply the Render Blueprint

1. Push the deployment branch to GitHub, or merge it after the active implementation run has reached a verified checkpoint.
2. In Render, select **New → Blueprint** and connect `saloni-1919/nexusos`.
3. Select the branch containing `render.yaml`.
4. When prompted, provide:
   - `DATABASE_URL`: the TiDB MySQL connection string.
   - `SUPER_ADMIN_EMAIL`: the private email that will be used for the platform owner account.
5. Confirm the three service names and free settings. Do not add a paid worker or database.
6. Deploy `nexusos-api-saloni` first. Its start command applies reviewed migrations and then starts the bundled server.
7. Confirm the API hostname. If it differs from `nexusos-api-saloni.onrender.com`, update both static-site rewrite destinations.
8. Deploy the admin and customer static sites.

### 3. Create access accounts

Regular user:

1. Open the customer URL and use `/#/register`.
2. Register with an email that is **not** `SUPER_ADMIN_EMAIL`.
3. Create an organization and use the customer modules through internal navigation.

Platform administrator:

1. Open the customer URL and register using the exact `SUPER_ADMIN_EMAIL` value.
2. Open the admin URL and sign in with that account.
3. Enable MFA from Settings.
4. Confirm that Overview, Users, Organizations, Audit Logs, and System are available.

Company administrators continue to manage their own organizations through the customer application. Only the configured platform-owner email receives super-admin authorization from the backend.

## Local production-build verification

Verified on 31 December 2026 against the isolated hosting branch, a production Node/Hono server, and a disposable test database. These checks do not use or modify production data.

- `npm ci --legacy-peer-deps`, `npm run check`, the default build, both surface builds, and Render Blueprint schema validation passed.
- Both local static-site `/api/health` proxies returned the shared API's successful health response.
- Customer registration, login, dashboard loading, logout, and authenticated reload/session restoration worked.
- The customer build exposed no Admin Panel links. Direct navigation to `/#/admin` redirected to `/#/dashboard`.
- The administrator signed in through the independent admin surface. A saved session also restored successfully in a fresh browser.
- Overview, Users, Organizations, Audit Logs, and System all loaded. The fresh administrator session had no failed API responses, page errors, or console errors during those checks.
- An authenticated non-admin received HTTP 403 (`Super admin access required`) from an admin API and could not load the admin interface.
- Logout returned both surfaces to their login pages and cleared the browser session token.
- Admin and customer layouts had no horizontal document overflow at 390 × 844. The existing admin header and tabs are visually crowded at that width; they were not redesigned under this hosting-only assignment.
- The deliberate non-admin denial produced an expected 403 browser resource entry. An in-flight runtime-log request also returned 403 after administrator logout; neither was an unexpected application exception.

External deployment remains blocked on Render and TiDB account access. No provider hostname has been confirmed, no hosted URL has been verified, and TiDB migration compatibility remains unproved until the real deployment acceptance run.

## Hosted verification checklist

Run these checks against the actual provider URLs. Do not mark deployment complete from build success alone.

- [ ] `https://<api-host>/api/health` returns a successful JSON health response.
- [ ] `https://<admin-host>/api/health` returns the same health response through the static-site rewrite.
- [ ] `https://<customer-host>/api/health` returns the same health response through the static-site rewrite.
- [ ] The customer registration and login flow works in a real browser.
- [ ] A regular user can create and read organization-scoped records.
- [ ] The configured administrator can sign in to the admin website and load all five existing tabs.
- [ ] A non-admin account cannot load the admin interface or call admin APIs successfully.
- [ ] Logout and session restoration work on both application websites.
- [ ] No secrets appear in browser assets, deployment logs, Git history, or screenshots.
- [ ] The existing GitHub Pages website has not been redeployed or modified by this work.
- [ ] Desktop and mobile layouts remain usable, with no new console errors or failed API requests.

## Free hosting costs and boundaries

| Component | Initial cost | Boundary |
| --- | ---: | --- |
| Existing GitHub Pages site | $0 | Unchanged |
| Two Render static sites | $0 within current static-site allowances | Provider bandwidth and pipeline limits apply |
| One Render free web service | $0 | Sleeps after 15 minutes without incoming traffic; cold starts can take about a minute |
| One TiDB MySQL-compatible Starter instance | $0 with spending limit 0 and usage within the free quota | Connections/throttling can be restricted after quota exhaustion |
| Background workers | $0 configuration only | No separate free Render worker is included; the in-process worker runs only while the API is awake |
| Email | $0 local file transport only | Render's filesystem is ephemeral; real SendGrid delivery is not configured |
| Domains | $0 | Provider-assigned URLs only |

## Deployment limitations to document, not fix within this hosting task

- Cold starts and free-tier availability are not production SLAs.
- Scheduled/durable work is not guaranteed to run while the free API is asleep.
- Multi-instance operation is not enabled by this Blueprint.
- File-based email is for non-production testing and is not durable external delivery.
- Production backup/restoration, disaster recovery, and infrastructure acceptance remain separate tasks.
- TiDB compatibility must be proved by the actual migration and application acceptance run.
- Existing missing product features remain missing; this hosting task does not implement them.

## Rollback

- Disable automatic deployment for the affected Render service.
- Roll back that service to its previous verified Render deployment.
- Do not run destructive database rollback steps.
- Do not touch the GitHub Pages deployment or `gh-pages` branch.
