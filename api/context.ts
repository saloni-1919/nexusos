import type { FetchCreateContextFnOptions } from "@trpc/server/adapters/fetch";
import { getAccessibleOrganizationId, validateSession } from "./services/auth";
import type { AuthContext } from "./middleware/auth";

export async function createContext({ req }: FetchCreateContextFnOptions): Promise<{ auth: AuthContext }> {
  const cookieToken = req.headers.get("cookie")?.split(";").map((part) => part.trim())
    .find((part) => part.startsWith("nexus_session="))?.split("=").slice(1).join("=") || "";
  const token = req.headers.get("Authorization")?.replace("Bearer ", "") || decodeURIComponent(cookieToken);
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
      auth.organizationId = await getAccessibleOrganizationId(result.user.id, auth.organizationId);
      const superAdminEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
      auth.isSuperAdmin = Boolean(superAdminEmail && superAdminEmail !== "demo@nexusos.io" && result.user.email.toLowerCase() === superAdminEmail);
    }
  }

  return { auth };
}

export type TrpcContext = Awaited<ReturnType<typeof createContext>>;
