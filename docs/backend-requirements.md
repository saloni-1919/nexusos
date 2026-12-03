# NexusOS — Backend Requirements & API Contract

## Context

NexusOS is an existing static React + TypeScript frontend (hosted on GitHub Pages)
for a unified business-operations platform demo. It currently keeps all state in
`localStorage`. You are building its **real backend**: durable server-side
persistence for the operations core and the pilot intake form. Do NOT rebuild the
UI; the local frontend will call your API.

Client type: browser SPA (cross-origin fetch from a static site).

## Core concept: anonymous workspaces

No user accounts in this iteration. Each visitor gets a **workspace** identified by
a server-generated unguessable ID (UUIDv4 or better). The workspace ID is a
capability: anyone who has it can read and mutate that workspace. The frontend
stores it in localStorage and can share it via URL. Workspaces must be durable
(server-side database — not in-memory, not localStorage).

On first access the workspace is seeded with the demo dataset below.

## Entities

### Supplier
```
{ id: string ("SUP-01"), name: string }
```
Seed: SUP-01 Nordvik Components · SUP-02 Atlas Packaging Co · SUP-03 Meridian Metals

### Product
```
{ sku: string, name: string, stock: int, reorderPoint: int, unitCost: number, supplierId: string }
```
Seed:
- WDG-A Widget A, stock 34, reorderPoint 50, unitCost 42.00, SUP-01
- WDG-B Widget B, stock 120, reorderPoint 60, unitCost 28.50, SUP-01
- GDG-X Gadget X, stock 12, reorderPoint 40, unitCost 96.75, SUP-03
- CMP-Z Component Z, stock 210, reorderPoint 80, unitCost 11.20, SUP-02

### PurchaseOrder
```
{ id: string ("PO-1020"… sequential per workspace, seed counter at 1020),
  supplierId: string, productSku: string, qty: int > 0,
  status: "pending" | "approved" | "received",
  createdAt: string (HH:MM:SS local time ok), total: number (qty × unitCost, 2dp) }
```
Seed: PO-1018 (SUP-01, WDG-B, 100, approved, total 2850.00) ·
PO-1019 (SUP-03, GDG-X, 40, pending, total 3870.00)

### Event (audit feed)
```
{ at: string (HH:MM:SS), text: string, tone: "info" | "ok" | "warn" }
```
Every mutation appends an event. Keep the newest 30 per workspace.
Seed: "10:03:15 PO-1019 created — awaiting approval" (info) ·
"09:12:40 PO-1018 approved by Finance" (ok)

### Alert dismissal
Per-workspace list of product SKUs whose low-stock alert was dismissed. A dismissal
**re-arms** (is removed) automatically when that product's stock returns to ≥ its
reorder point (i.e. on receive).

### PilotRequest
```
{ id: string, name: string, company: string, email: string,
  teamSize: string, stack: string[], notes: string, createdAt: ISO8601 }
```

## API contract

Base path `/api`. JSON everywhere. Errors use a consistent envelope:
`{ "error": { "code": string, "message": string } }` with an appropriate HTTP status.

| Method & path | Description | Success | Errors |
| --- | --- | --- | --- |
| `GET /api/health` | Liveness | 200 `{ "ok": true }` | — |
| `POST /api/workspaces` | Create + seed a workspace. Body: `{}` | 201 `{ id, state }` | — |
| `GET /api/workspaces/:id` | Full workspace state: suppliers, products, orders, events, dismissedAlerts, nextPoNum | 200 | 404 unknown id |
| `POST /api/workspaces/:id/reset` | Re-seed the workspace | 200 `{ state }` | 404 |
| `POST /api/workspaces/:id/orders` | Create PO. Body `{ supplierId, productSku, qty }` | 201 `{ order, state }` | 400 invalid body / qty not a positive integer / unknown supplier or product; 404 |
| `POST /api/workspaces/:id/orders/:orderId/approve` | pending → approved | 200 `{ order, state }` | 404 unknown; 409 not pending |
| `POST /api/workspaces/:id/orders/:orderId/receive` | approved → received; **atomically** increments product stock and re-arms alert dismissals | 200 `{ order, state }` | 404 unknown; 409 not approved |
| `POST /api/workspaces/:id/alerts/:sku/dismiss` | Dismiss low-stock alert for a product | 200 `{ state }` | 404 |
| `POST /api/workspaces/:id/reorder/:sku` | Corrective action: create an approval-gated PO for the shortfall (`reorderPoint*2 − stock`, min 1) from the product's preferred supplier. Must refuse if an open (pending/approved) PO already exists for that product, or stock ≥ reorderPoint | 201 `{ order, state }` | 404; 409 open PO exists or not below threshold |
| `POST /api/pilot-requests` | Store a pilot intake submission | 201 `{ id }` | 400 missing name/email/company or invalid email |
| `GET /api/pilot-requests` | List submissions — **requires admin auth** | 200 `{ items }` | 401 without valid token |

### Admin auth
`GET /api/pilot-requests` requires header `Authorization: Bearer <ADMIN_TOKEN>`.
The token value is a server-side secret configured through the platform's
environment/secrets mechanism under the name `ADMIN_TOKEN` — never hard-code it
and never return it in any response. (I will set the actual value myself.)

### Derived rules the server must enforce
- `total` is always computed server-side from the product's current `unitCost`.
- PO ids are sequential per workspace: `PO-<nextPoNum>`, counter increments.
- Receiving a PO is one atomic step: status change + stock increment + dismissal
  re-arm evaluation. No partial application on failure.
- Events are appended for: order created, approved, received, alert dismissed,
  reorder created (tone "warn"), reset (tone "info").

## CORS

Allow cross-origin browser calls (including `OPTIONS` preflight and the
`content-type` and `authorization` headers) from these origins:
- `http://localhost:7100`
- `http://localhost:5173`
- `https://saloni-1919.github.io`

Note in your reply any browser/cross-origin limitations you encounter.

## Acceptance cases (run them, show results)

1. `GET /api/health` → 200.
2. Create workspace → state contains 4 products, 2 orders, 2 events, `nextPoNum: 1020`.
3. Create order `{ supplierId: "SUP-01", productSku: "WDG-A", qty: 50 }` → 201,
   order id `PO-1020`, status `pending`, total `2100.00`, an event appended.
4. Approve `PO-1020` → 200 approved. Receive `PO-1020` → 200 received and
   WDG-A stock = 84 (34 + 50).
5. Create order with `qty: -5` → 400 with error envelope.
6. Approve an already-approved order → 409.
7. `GET /api/workspaces/does-not-exist` → 404.
8. Reorder for GDG-X (stock 12 < 40): first call → 201, qty 68, supplier SUP-03,
   status pending; second call → 409 (open PO exists).
9. `POST /api/pilot-requests` with valid body → 201; with missing email → 400.
10. `GET /api/pilot-requests` without token → 401; with valid `ADMIN_TOKEN` → 200.

## Deliverables

- A publishable website version saved in this chat when everything passes.
- In your final message: version info, all API paths with example requests/responses,
  the auth contract, required configuration names, and any requirement you could
  not implement (state it explicitly — do not fake storage or auth).
- Do NOT claim public deployment; the local agent publishes and verifies next.
