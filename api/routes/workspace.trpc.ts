import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import { createRouter, authedQuery, authedMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { memberships, workspaces } from "@db/schema";

async function assertMembership(userId: string, organizationId: string) {
  const [membership] = await getDb().select().from(memberships).where(and(
    eq(memberships.userId, userId),
    eq(memberships.organizationId, organizationId),
  )).limit(1);
  if (!membership) throw new Error("Not a member of this organization");
}

export const workspaceRouter = createRouter({
  list: authedQuery.input(z.object({ organizationId: z.string().min(1) })).query(async ({ input, ctx }) => {
    await assertMembership(ctx.auth.user!.id, input.organizationId);
    return getDb().select().from(workspaces).where(and(
      eq(workspaces.organizationId, input.organizationId),
      eq(workspaces.status, "active"),
    )).orderBy(workspaces.name);
  }),

  create: authedMutation.input(z.object({
    organizationId: z.string().min(1),
    name: z.string().min(1).max(255),
    description: z.string().max(5000).optional(),
  })).mutation(async ({ input, ctx }) => {
    await assertMembership(ctx.auth.user!.id, input.organizationId);
    const id = createId();
    const slug = input.name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "workspace";
    await getDb().insert(workspaces).values({
      id,
      organizationId: input.organizationId,
      name: input.name,
      description: input.description,
      slug: `${slug}-${id.slice(0, 6)}`,
      createdBy: ctx.auth.user!.id,
    });
    return { id };
  }),
});
