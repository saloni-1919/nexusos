/**
 * NexusOS backend client — matches docs/backend-requirements.md.
 *
 * The base URL is injected at build time via VITE_API_BASE_URL. When it is
 * absent the app runs in local-only mode (localStorage), so the GitHub Pages
 * demo keeps working without a backend.
 */

import { apiFetch } from './csrf'

export const API_BASE: string | null = import.meta.env.VITE_API_BASE_URL ?? null

export interface ApiError {
  error: { code: string; message: string }
}

export class ApiRequestError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = status
    this.code = code
  }
}

async function request<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  if (!API_BASE) throw new ApiRequestError(0, 'NO_BACKEND', 'No backend configured')
  const res = await apiFetch(`${API_BASE}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const data: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const err = data as ApiError | null
    throw new ApiRequestError(res.status, err?.error?.code ?? 'UNKNOWN', err?.error?.message ?? res.statusText)
  }
  return data as T
}

// --- types mirroring the ops state ----------------------------------------

export interface ApiSupplier {
  id: string
  name: string
}

export interface ApiProduct {
  sku: string
  name: string
  stock: number
  reorderPoint: number
  unitCost: number
  supplierId: string
}

export type ApiPOStatus = 'pending' | 'approved' | 'received'

export interface ApiPurchaseOrder {
  id: string
  supplierId: string
  productSku: string
  qty: number
  status: ApiPOStatus
  createdAt: string
  total: number
}

export interface ApiEvent {
  at: string
  text: string
  tone: 'info' | 'ok' | 'warn'
}

export interface ApiWorkspaceState {
  suppliers: ApiSupplier[]
  products: ApiProduct[]
  orders: ApiPurchaseOrder[]
  events: ApiEvent[]
  nextPoNum: number
  dismissedAlerts: string[]
}

export interface ApiOrderResult {
  order: ApiPurchaseOrder
  state: ApiWorkspaceState
}

// --- workspace --------------------------------------------------------------

export const api = {
  health: () => request<{ ok: boolean }>('GET', '/api/health'),

  createWorkspace: () => request<{ id: string; state: ApiWorkspaceState }>('POST', '/api/workspaces', {}),

  getWorkspace: (id: string) => request<ApiWorkspaceState>('GET', `/api/workspaces/${id}`),

  resetWorkspace: (id: string) =>
    request<{ state: ApiWorkspaceState }>('POST', `/api/workspaces/${id}/reset`, {}),

  createOrder: (id: string, input: { supplierId: string; productSku: string; qty: number }) =>
    request<ApiOrderResult>('POST', `/api/workspaces/${id}/orders`, input),

  approveOrder: (id: string, orderId: string) =>
    request<ApiOrderResult>('POST', `/api/workspaces/${id}/orders/${orderId}/approve`, {}),

  receiveOrder: (id: string, orderId: string) =>
    request<ApiOrderResult>('POST', `/api/workspaces/${id}/orders/${orderId}/receive`, {}),

  dismissAlert: (id: string, sku: string) =>
    request<{ state: ApiWorkspaceState }>('POST', `/api/workspaces/${id}/alerts/${sku}/dismiss`, {}),

  reorder: (id: string, sku: string) =>
    request<ApiOrderResult>('POST', `/api/workspaces/${id}/reorder/${sku}`, {}),

  submitPilotRequest: (input: {
    name: string
    company: string
    email: string
    teamSize: string
    stack: string[]
    notes: string
  }) => request<{ id: string }>('POST', '/api/pilot-requests', input),

  listPilotRequests: (token: string) =>
    request<{ items: unknown[] }>('GET', '/api/pilot-requests', undefined, token),
}
