import type { FetchCreateContextFnOptions } from "@trpc/server/adapters/fetch";
import { validateSession } from "./services/auth";
import type { AuthContext } from "../middleware/auth";

export async function createContext({ req }: FetchCreateContextFnOptions): Promise<{ auth: AuthContext }> {
  const token = req.headers.get("Authorization")?.replace("Bearer ", "") || "";
  const auth: AuthContext = {
    user: null,
    session: null,
    organizationId: req.headers.get("X-Organization-Id"),
    workspaceId: req.headers.get("X-Workspace-Id"),
    isAuthenticated: false,
    isSuperAdmin: false,
  };

  if (token) {
    const result = await validateSession(token);
    if (result) {
      auth.user = {
        id: result.user.id,
        email: result.user.email,
        name: result.user.name,
        avatarUrl: result.user.avatarUrl,
      };
      auth.session = { id: result.session.id, token };
      auth.isAuthenticated = true;
      auth.isSuperAdmin = result.user.email === process.env.SUPER_ADMIN_EMAIL;
    }
  }

  return { auth };
}

export type TrpcContext = Awaited<ReturnType<typeof createContext>>;
