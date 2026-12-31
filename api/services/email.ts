import { eq } from "drizzle-orm";
import { emailDeliveries } from "@db/schema";
import { getDb } from "../queries/connection";

export type EmailContent = { subject: string; text: string; html: string };
export type EmailStatus = "not_configured" | "sent" | "failed";

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[character]!));

export function invitationEmail(input: { organizationName: string; inviterName: string; inviteUrl: string }): EmailContent {
  const subject = `${input.inviterName} invited you to ${input.organizationName} on NexusOS`;
  return {
    subject,
    text: `${input.inviterName} invited you to join ${input.organizationName} on NexusOS.\n\nAccept the invitation: ${input.inviteUrl}\n\nThis invitation expires in 7 days.`,
    html: `<p>${escapeHtml(input.inviterName)} invited you to join <strong>${escapeHtml(input.organizationName)}</strong> on NexusOS.</p><p><a href="${escapeHtml(input.inviteUrl)}">Accept the invitation</a></p><p>This invitation expires in 7 days.</p>`,
  };
}

export function alertEmail(input: { title: string; body: string; actionUrl?: string }): EmailContent {
  const link = input.actionUrl ? `<p><a href="${escapeHtml(input.actionUrl)}">Open NexusOS</a></p>` : "";
  return {
    subject: input.title,
    text: `${input.body}${input.actionUrl ? `\n\nOpen NexusOS: ${input.actionUrl}` : ""}`,
    html: `<p>${escapeHtml(input.body).replaceAll("\n", "<br>")}</p>${link}`,
  };
}

export function emailConfiguration() {
  return {
    configured: Boolean(process.env.SENDGRID_API_KEY && process.env.SENDGRID_FROM_EMAIL),
    fromEmail: process.env.SENDGRID_FROM_EMAIL || null,
  };
}

export async function sendEmail(deliveryId: string, recipient: string, content: EmailContent): Promise<{ status: EmailStatus; error?: string }> {
  const db = getDb();
  const apiKey = process.env.SENDGRID_API_KEY;
  const fromEmail = process.env.SENDGRID_FROM_EMAIL;
  if (!apiKey || !fromEmail) {
    await db.update(emailDeliveries).set({ status: "not_configured", error: "SendGrid is not configured" }).where(eq(emailDeliveries.id, deliveryId));
    return { status: "not_configured", error: "SendGrid is not configured" };
  }
  try {
    const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: recipient }] }],
        from: { email: fromEmail, name: process.env.SENDGRID_FROM_NAME || "NexusOS" },
        subject: content.subject,
        content: [{ type: "text/plain", value: content.text }, { type: "text/html", value: content.html }],
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      const providerError = (await response.text()).slice(0, 1000);
      await db.update(emailDeliveries).set({ status: "failed", error: `SendGrid returned ${response.status}: ${providerError}` }).where(eq(emailDeliveries.id, deliveryId));
      return { status: "failed", error: `SendGrid returned ${response.status}` };
    }
    const providerMessageId = response.headers.get("x-message-id");
    await db.update(emailDeliveries).set({ status: "sent", providerMessageId, sentAt: new Date(), error: null }).where(eq(emailDeliveries.id, deliveryId));
    return { status: "sent" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Email delivery failed";
    await db.update(emailDeliveries).set({ status: "failed", error: message.slice(0, 1000) }).where(eq(emailDeliveries.id, deliveryId));
    return { status: "failed", error: message };
  }
}
