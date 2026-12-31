import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import { createTRPCReact } from "@trpc/react-query";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import superjson from "superjson";
import type { AppRouter } from "../../api/router";
import { apiFetch } from "@/lib/csrf";

export const trpc = createTRPCReact<AppRouter>();
export type RouterInputs = inferRouterInputs<AppRouter>;
export type RouterOutputs = inferRouterOutputs<AppRouter>;

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

export function TRPCProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: {
      queries: { staleTime: 5000, retry: 1 },
      mutations: { retry: 0 },
    },
  }));

  const [trpcClient] = useState(() =>
    trpc.createClient({
      links: [
        httpBatchLink({
          transformer: superjson,
          url: `${API_BASE}/api/trpc`,
          fetch: (input, init) => apiFetch(input, init),
          headers() {
            const token = localStorage.getItem("nexus_session") || "";
            const orgId = localStorage.getItem("nexus-org") || "";
            const wsId = localStorage.getItem("nexus-ws") || "";
            return {
              Authorization: token ? `Bearer ${token}` : "",
              "X-Organization-Id": orgId,
              "X-Workspace-Id": wsId,
            };
          },
        }),
      ],
    })
  );

  return (
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </trpc.Provider>
  );
}
