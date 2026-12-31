import { z } from "zod";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import { TRPCError } from "@trpc/server";
import { authedMutation, authedQuery, createRouter } from "../middleware";
import { getDb } from "../queries/connection";
import { assertOrganizationMember } from "../services/tenant";
import { generateToken } from "../services/auth";
import { alertEmail, emailConfiguration, invitationEmail, sendEmail } from "../services/email";
import { emailDeliveries, invitations, memberships, organizations, roles, users } from "@db/schema";

async function assertOrganizationManager(userId: string, organizationId: string) {
  const membership = await assertOrganizationMember(userId, organizationId);
  if (!["role-owner", "role-admin"].includes(membership.roleId)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Organization administrator access required" });
  }
}

async function queueDelivery(input: {
  organizationId: string; recipient: string; subject: string;
  category: "invitation" | "alert" | "test"; createdBy: string;
}) {
  const id = createId();
  await getDb().insert(emailDeliveries).values({ ...input, id });
  return id;
}

export const emailRouter = createRouter({
  config: authedQuery.query(() => emailConfiguration()),

  invitations: authedQuery.input(z.object({ organizationId: z.string().min(1) })).query(async ({ input, ctx }) => {
    await assertOrganizationManager(ctx.auth.user!.id, input.organizationId);
    return getDb().select({
      id: invitations.id, email: invitations.email, roleId: invitations.roleId,
      expiresAt: invitations.expiresAt, acceptedAt: invitations.acceptedAt, createdAt: invitations.createdAt,
    }).from(invitations).where(eq(invitations.organizationId, input.organizationId)).orderBy(desc(invitations.createdAt)).limit(100);
  }),

  createInvitation: authedMutation.input(z.object({
    organizationId: z.string().min(1), email: z.string().trim().email().max(255),
    roleId: z.string().min(1), origin: z.string().url().max(500),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    await assertOrganizationManager(ctx.auth.user!.id, input.organizationId);
    const email = input.email.toLowerCase();
    const [role] = await db.select().from(roles).where(eq(roles.id, input.roleId)).limit(1);
    if (!role || ["super-admin", "owner"].includes(role.slug) || (role.organizationId && role.organizationId !== input.organizationId)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Select a non-owner organization role" });
    }
    const [existingMember] = await db.select({ id: memberships.id }).from(memberships)
      .innerJoin(users, eq(memberships.userId, users.id))
      .where(and(eq(memberships.organizationId, input.organizationId), eq(users.email, email))).limit(1);
    if (existingMember) throw new TRPCError({ code: "CONFLICT", message: "This person is already an organization member" });
    const [pending] = await db.select({ id: invitations.id }).from(invitations).where(and(
      eq(invitations.organizationId, input.organizationId), eq(invitations.email, email),
      isNull(invitations.acceptedAt), gt(invitations.expiresAt, new Date()),
    )).limit(1);
    if (pending) throw new TRPCError({ code: "CONFLICT", message: "An active invitation already exists for this email" });
    const [organization] = await db.select().from(organizations).where(eq(organizations.id, input.organizationId)).limit(1);
    if (!organization) throw new TRPCError({ code: "NOT_FOUND", message: "Organization not found" });
    const origin = new URL(input.origin);
    if (!["http:", "https:"].includes(origin.protocol)) throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid application origin" });
    const id = createId();
    const token = generateToken();
    const inviteUrl = `${origin.origin}/register?invite=${encodeURIComponent(token)}`;
    const content = invitationEmail({ organizationName: organization.name, inviterName: ctx.auth.user!.name || ctx.auth.user!.email, inviteUrl });
    await db.transaction(async (tx) => {
      await tx.insert(invitations).values({
        id, email, organizationId: input.organizationId, roleId: input.roleId,
        invitedBy: ctx.auth.user!.id, token, expiresAt: new Date(Date.now() + 7 * 86400000),
      });
    });
    const deliveryId = await queueDelivery({ organizationId: input.organizationId, recipient: email, subject: content.subject, category: "invitation", createdBy: ctx.auth.user!.id });
    const delivery = await sendEmail(deliveryId, email, content);
    return { id, inviteUrl, deliveryStatus: delivery.status, deliveryError: delivery.error };
  }),

  acceptInvitation: authedMutation.input(z.object({ token: z.string().min(20).max(255) })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const [invitation] = await db.select().from(invitations).where(eq(invitations.token, input.token)).limit(1);
    if (!invitation || invitation.acceptedAt || invitation.expiresAt < new Date()) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Invitation is invalid, expired, or already accepted" });
    }
    if (ctx.auth.user!.email.toLowerCase() !== invitation.email.toLowerCase()) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Sign in with the email address that received this invitation" });
    }
    const [existing] = await db.select({ id: memberships.id }).from(memberships).where(and(
      eq(memberships.userId, ctx.auth.user!.id), eq(memberships.organizationId, invitation.organizationId),
    )).limit(1);
    if (!existing) {
      await db.insert(memberships).values({
        id: createId(), userId: ctx.auth.user!.id, organizationId: invitation.organizationId,
        roleId: invitation.roleId, invitedBy: invitation.invitedBy, acceptedAt: new Date(),
      });
    }
    await db.update(invitations).set({ acceptedAt: new Date() }).where(eq(invitations.id, invitation.id));
    return { ok: true, organizationId: invitation.organizationId };
  }),

  sendAlert: authedMutation.input(z.object({
    organizationId: z.string().min(1), recipient: z.string().trim().email().max(255),
    title: z.string().trim().min(1).max(255), body: z.string().trim().min(1).max(5000),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    await assertOrganizationManager(ctx.auth.user!.id, input.organizationId);
    const recipient = input.recipient.toLowerCase();
    const [member] = await db.select({ id: memberships.id }).from(memberships).innerJoin(users, eq(memberships.userId, users.id))
      .where(and(eq(memberships.organizationId, input.organizationId), eq(users.email, recipient))).limit(1);
    if (!member) throw new TRPCError({ code: "BAD_REQUEST", message: "Alerts can only be sent to members of this organization" });
    const content = alertEmail({ title: input.title, body: input.body });
    const deliveryId = await queueDelivery({ organizationId: input.organizationId, recipient, subject: content.subject, category: "alert", createdBy: ctx.auth.user!.id });
    const delivery = await sendEmail(deliveryId, recipient, content);
    return { deliveryStatus: delivery.status, deliveryError: delivery.error };
  }),

  sendTest: authedMutation.input(z.object({ organizationId: z.string().min(1) })).mutation(async ({ input, ctx }) => {
    await assertOrganizationManager(ctx.auth.user!.id, input.organizationId);
    const recipient = ctx.auth.user!.email;
    const content = alertEmail({ title: "NexusOS email configuration test", body: "The configured email transport accepted this test message. SendGrid acceptance is only reported when SendGrid is the active transport." });
    const deliveryId = await queueDelivery({ organizationId: input.organizationId, recipient, subject: content.subject, category: "test", createdBy: ctx.auth.user!.id });
    return sendEmail(deliveryId, recipient, content);
  }),

  deliveries: authedQuery.input(z.object({ organizationId: z.string().min(1) })).query(async ({ input, ctx }) => {
    await assertOrganizationManager(ctx.auth.user!.id, input.organizationId);
    return getDb().select({
      id: emailDeliveries.id, recipient: emailDeliveries.recipient, subject: emailDeliveries.subject,
      category: emailDeliveries.category, status: emailDeliveries.status, error: emailDeliveries.error,
      providerMessageId: emailDeliveries.providerMessageId, createdAt: emailDeliveries.createdAt, sentAt: emailDeliveries.sentAt,
    }).from(emailDeliveries).where(eq(emailDeliveries.organizationId, input.organizationId)).orderBy(desc(emailDeliveries.createdAt)).limit(100);
  }),
});
