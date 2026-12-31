import { describe, it, expect } from 'vitest'

const API = 'http://localhost:3000/api'

const runIntegration = process.env.RUN_API_INTEGRATION === 'true'

describe.skipIf(!runIntegration)('NexusOS REST API (requires running server and test database)', () => {
  let workspaceId: string

  it('POST /workspaces — creates workspace with seed data', async () => {
    const res = await fetch(`${API}/workspaces`, { method: 'POST' })
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.id).toBeDefined()
    expect(body.state).toBeDefined()
    expect(body.state.suppliers).toHaveLength(3)
    expect(body.state.products).toHaveLength(4)
    workspaceId = body.id
  })

  it('GET /workspaces/:id — returns workspace state', async () => {
    const res = await fetch(`${API}/workspaces/${workspaceId}`)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.products).toHaveLength(4)
    expect(body.orders).toHaveLength(2)
  })

  it('POST /workspaces/:id/orders — creates a purchase order', async () => {
    const res = await fetch(`${API}/workspaces/${workspaceId}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ supplierId: 'SUP-01', productSku: 'WDG-A', qty: 10 }),
    })
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.order.id).toMatch(/^PO-\d+$/)
    expect(body.order.status).toBe('pending')
  })

  it('POST /workspaces/:id/orders/:orderId/approve — approves pending order', async () => {
    const stateRes = await fetch(`${API}/workspaces/${workspaceId}`)
    const state = await stateRes.json()
    const pendingOrder = state.orders.find((order: { status: string }) => order.status === 'pending')
    expect(pendingOrder).toBeDefined()

    const res = await fetch(`${API}/workspaces/${workspaceId}/orders/${pendingOrder.id}/approve`, { method: 'POST' })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.order.status).toBe('approved')
  })

  it('POST /workspaces/:id/reorder/:sku — auto-reorders low stock', async () => {
    const res = await fetch(`${API}/workspaces/${workspaceId}/reorder/GDG-X`, { method: 'POST' })
    expect([201, 409]).toContain(res.status)
  })

  it('POST /pilot-requests — submits pilot intake', async () => {
    const res = await fetch(`${API}/pilot-requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test User',
        company: 'TestCo',
        email: 'test@example.com',
        teamSize: '1-10',
        stack: ['React', 'Node'],
        notes: 'Testing',
      }),
    })
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.id).toBeDefined()
  })

  it('GET /pilot-requests — requires admin token', async () => {
    const res = await fetch(`${API}/pilot-requests`)
    expect(res.status).toBe(401)
  })
})
