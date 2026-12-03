import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  approvePO,
  createPO,
  createReorderPO,
  dismissAlert,
  initialOpsState,
  loadOpsState,
  receivePO,
  saveOpsState,
  type OpsState,
} from '@/lib/ops'
import { API_BASE, api } from '@/lib/api'

const WORKSPACE_KEY = 'nexusos-workspace-id'

interface OpsStore {
  state: OpsState
  /** true once the initial state is known (instant in local mode, after fetch in API mode) */
  ready: boolean
  /** 'api' when talking to the deployed backend, 'local' for browser-only persistence */
  mode: 'api' | 'local'
  /** the shareable workspace id in API mode */
  workspaceId: string | null
  createPO: (supplierId: string, productSku: string, qty: number) => void
  approvePO: (id: string) => void
  receivePO: (id: string) => void
  dismissAlert: (sku: string) => void
  reorderPO: (sku: string) => void
  resetDemo: () => void
}

const OpsContext = createContext<OpsStore | null>(null)

/**
 * Shared operations state for the Operations and Dashboard sections.
 * Dual mode: with VITE_API_BASE_URL set, state lives in the deployed backend
 * (anonymous workspace, shareable by id); otherwise it persists in localStorage.
 */
export function OpsProvider({ children }: { children: ReactNode }) {
  const apiMode = API_BASE !== null
  const [state, setState] = useState<OpsState>(() => (apiMode ? initialOpsState() : loadOpsState()))
  const [ready, setReady] = useState(!apiMode)
  const [workspaceId, setWorkspaceId] = useState<string | null>(null)
  const busy = useRef(false)

  // API mode: restore or create the workspace, then hydrate state.
  useEffect(() => {
    if (!apiMode) return
    let cancelled = false
    ;(async () => {
      try {
        let id = localStorage.getItem(WORKSPACE_KEY)
        if (id) {
          try {
            const s = await api.getWorkspace(id)
            if (!cancelled) {
              setState(s)
              setWorkspaceId(id)
              setReady(true)
            }
            return
          } catch {
            localStorage.removeItem(WORKSPACE_KEY) // stale id → fresh workspace
            id = null
          }
        }
        const created = await api.createWorkspace()
        if (!cancelled) {
          localStorage.setItem(WORKSPACE_KEY, created.id)
          setState(created.state)
          setWorkspaceId(created.id)
          setReady(true)
        }
      } catch {
        if (!cancelled) setReady(true) // backend unreachable → stay on seed state, fail soft
      }
    })()
    return () => {
      cancelled = true
    }
  }, [apiMode])

  // Local mode: persist every change to localStorage.
  useEffect(() => {
    if (!apiMode) saveOpsState(state)
  }, [apiMode, state])

  /** Run a mutation: API mode replaces state from the server; local mode applies the pure function. */
  const mutate = useCallback(
    (localFn: (s: OpsState) => OpsState, apiFn?: (workspaceId: string) => Promise<{ state: OpsState }>) => {
      if (!apiMode || !apiFn) {
        setState((s) => localFn(s))
        return
      }
      if (!workspaceId || busy.current) return
      busy.current = true
      apiFn(workspaceId)
        .then((r) => setState(r.state))
        .catch(() => {
          /* keep the last known server state on failure */
        })
        .finally(() => {
          busy.current = false
        })
    },
    [apiMode, workspaceId],
  )

  const store: OpsStore = {
    state,
    ready,
    mode: apiMode ? 'api' : 'local',
    workspaceId,
    createPO: (supplierId, productSku, qty) =>
      mutate((s) => createPO(s, supplierId, productSku, qty), (id) => api.createOrder(id, { supplierId, productSku, qty })),
    approvePO: (orderId) => mutate((s) => approvePO(s, orderId), (id) => api.approveOrder(id, orderId)),
    receivePO: (orderId) => mutate((s) => receivePO(s, orderId), (id) => api.receiveOrder(id, orderId)),
    dismissAlert: (sku) => mutate((s) => dismissAlert(s, sku), (id) => api.dismissAlert(id, sku)),
    reorderPO: (sku) => mutate((s) => createReorderPO(s, sku), (id) => api.reorder(id, sku)),
    resetDemo: () => mutate(() => initialOpsState(), async (id) => api.resetWorkspace(id)),
  }

  return <OpsContext.Provider value={store}>{children}</OpsContext.Provider>
}

export function useOps(): OpsStore {
  const ctx = useContext(OpsContext)
  if (!ctx) throw new Error('useOps must be used inside OpsProvider')
  return ctx
}
