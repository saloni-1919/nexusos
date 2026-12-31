import { createMiddleware } from "hono/factory";
import { getAccessibleOrganizationId, validateSession } from "../services/auth";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { Context, Next } from "hono";

export interface AuthContext {
  user: { id: string; email: string; name: string | null; avatarUrl: string | null } | null;
  session: { id: string; token: string } | null;
  organizationId: string | null;
  workspaceId: string | null;
  isAuthenticated: boolean;
  isSuperAdmin: boolean;
}

export const authMiddleware = createMiddleware(async (c: Context, next: Next) => {
  const token = c.req.header("Authorization")?.replace("Bearer ", "") || getCookie(c, "nexus_session") || "";
  const auth: AuthContext = {
    user: null,
    session: null,
    organizationId: c.req.header("X-Organization-Id") || getCookie(c, "nexus_org") || null,
    workspaceId: c.req.header("X-Workspace-Id") || getCookie(c, "nexus_ws") || null,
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

  c.set("auth", auth);
  await next();
});

export const requireAuth = createMiddleware(async (c: Context, next: Next) => {
  const auth = c.get("auth") as AuthContext;
  if (!auth.isAuthenticated) {
    return c.json({ error: { code: "UNAUTHORIZED", message: "Authentication required" } }, 401);
  }
  await next();
});

export const requireSuperAdmin = createMiddleware(async (c: Context, next: Next) => {
  const auth = c.get("auth") as AuthContext;
  if (!auth.isAuthenticated || !auth.isSuperAdmin) {
    return c.json({ error: { code: "FORBIDDEN", message: "Super admin access required" } }, 403);
  }
  await next();
});

export const setSessionCookie = (c: Context, token: string) => {
  setCookie(c, "nexus_session", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24, // 24 hours
    path: "/",
  });
};

export const clearSessionCookie = (c: Context) => {
  deleteCookie(c, "nexus_session", { path: "/" });
  deleteCookie(c, "nexus_org", { path: "/" });
  deleteCookie(c, "nexus_ws", { path: "/" });
};
