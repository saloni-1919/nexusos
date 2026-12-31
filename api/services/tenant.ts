import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { memberships, workspaces } from "@db/schema";
import { getDb } from "../queries/connection";

export async function assertOrganizationMember(userId: string, organizationId: string) {
  if (!organizationId) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Organization is required" });
  }
  const [membership] = await getDb().select().from(memberships).where(and(
    eq(memberships.userId, userId),
    eq(memberships.organizationId, organizationId),
  )).limit(1);
  if (!membership) {
    throw new TRPCError({ code: "FORBIDDEN", message: "You do not have access to this organization" });
  }
  return membership;
}

export async function assertWorkspaceAccess(userId: string, organizationId: string, workspaceId: string) {
  await assertOrganizationMember(userId, organizationId);
  const [workspace] = await getDb().select().from(workspaces).where(and(
    eq(workspaces.id, workspaceId),
    eq(workspaces.organizationId, organizationId),
    eq(workspaces.status, "active"),
  )).limit(1);
  if (!workspace) {
    throw new TRPCError({ code: "FORBIDDEN", message: "You do not have access to this workspace" });
  }
  return workspace;
}
