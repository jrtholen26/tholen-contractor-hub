// The one place invitation emails leave from. They are sent through Resend with the
// server-side secret RESEND_API_KEY, to the invited address only. The invitation link (and so
// the token) goes into the email body and nowhere else: it is never logged and never returned.
import { format } from "date-fns";

import { INVITATION_DAYS, invitationTokenSchema, inviteSchema, type EmailFailure } from "./team";

const RESEND_ENDPOINT = "https://api.resend.com/emails";
export const INVITATION_SENDER = "Tholen Contractor Hub <no-reply@tholensystems.com>";
const TIMEOUT_MS = 10_000;

export interface InvitationEmail {
  to: string;
  businessName: string;
  roleLabel: string;
  inviterName: string;
  /** The full address that opens the invitation. Never logged or returned. */
  link: string;
  expiresAt: string;
}

export type DeliveryResult = { sent: true } | { sent: false; reason: EmailFailure };

const apiKey = () => process.env["RESEND_API_KEY"]?.trim() || null;

export function invitationEmailReady(): boolean {
  return apiKey() !== null;
}

function httpsOrigin(value: string | null | undefined, allowLocal: boolean): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.username || url.password) return null;
    if (url.protocol === "https:" || (allowLocal && local && url.protocol === "http:")) return url.origin;
  } catch {
    // Not an address at all.
  }
  return null;
}

const previewHost = (origin: string) => {
  const host = new URL(origin).hostname;
  return host === "localhost" || host === "127.0.0.1" || host.endsWith(".lovable.app");
};

/**
 * The web address invitation links point at. A link carries a one-time token, so it must only
 * ever lead to this app: the server setting APP_URL wins when present; otherwise it is the
 * address this very request was served from. The browser's Origin header is trusted only in
 * development, where the preview sits behind a proxy, and only for preview hosts.
 */
export function invitationBaseUrl(
  request: { url: string; origin: string | null },
  options: { dev?: boolean; appUrl?: string | undefined } = {},
): string | null {
  const dev = options.dev ?? import.meta.env.DEV;
  const configured = httpsOrigin("appUrl" in options ? options.appUrl : process.env["APP_URL"], false);
  if (configured) return configured;
  if (dev) {
    const fromBrowser = httpsOrigin(request.origin, true);
    if (fromBrowser && previewHost(fromBrowser)) return fromBrowser;
  }
  return httpsOrigin(request.url, dev);
}

/** Reads the current request for invitationBaseUrl. Only callable inside a server function. */
export async function requestBaseUrl(): Promise<string | null> {
  const { getRequest } = await import("@tanstack/react-start/server");
  const request = getRequest();
  return invitationBaseUrl({ url: request.url, origin: request.headers.get("origin") });
}

export function invitationLink(baseUrl: string, token: string): string {
  return `${new URL(baseUrl).origin}/invite/${invitationTokenSchema.parse(token)}`;
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
/** Names come from people, so they are flattened to one short line before they reach an email. */
const oneLine = (value: string, fallback: string) =>
  value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || fallback;

export function buildInvitationEmail(email: InvitationEmail) {
  const business = oneLine(email.businessName, "a business");
  const inviter = oneLine(email.inviterName, "A team member");
  const role = oneLine(email.roleLabel, "team member");
  const expires = format(new Date(email.expiresAt), "MMMM d, yyyy");
  const subject = `You're invited to join ${business} on Tholen Contractor Hub`;
  const intro = `${inviter} invited you to join ${business} on Tholen Contractor Hub as: ${role}.`;
  const steps = [
    "Open the invitation link.",
    `Sign in, or create an account, using this email address (${email.to}).`,
    "Review the invitation and choose Accept.",
  ];
  const expiry = `This invitation expires in ${INVITATION_DAYS} days, on ${expires}, and can be used once.`;
  const ignore = "If you weren't expecting this invitation, you can ignore this email. Nothing happens unless you accept.";

  const text = [
    intro,
    "",
    "To accept:",
    ...steps.map((step, index) => `${index + 1}. ${step}`),
    "",
    `Invitation link: ${email.link}`,
    "",
    expiry,
    "",
    ignore,
  ].join("\n");

  const link = escapeHtml(email.link);
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="color-scheme" content="dark"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:24px 12px;background:#111827;font-family:Inter,Arial,Helvetica,sans-serif;color:#F9FAFB;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#1F2937;border:1px solid #334155;border-radius:8px;">
<tr><td style="padding:28px;">
<p style="margin:0 0 20px;font-size:13px;color:#9CA3AF;">Tholen Contractor Hub</p>
<h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#F9FAFB;">You're invited to join ${escapeHtml(business)}</h1>
<p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#F9FAFB;">${escapeHtml(inviter)} invited you to join <strong>${escapeHtml(business)}</strong> as: <strong>${escapeHtml(role)}</strong>.</p>
<p style="margin:0 0 24px;"><a href="${link}" style="display:inline-block;padding:12px 20px;background:#3B82F6;color:#F9FAFB;font-size:15px;font-weight:600;text-decoration:none;border-radius:6px;">Open invitation</a></p>
<p style="margin:0 0 8px;font-size:14px;color:#F9FAFB;">To accept:</p>
<ol style="margin:0 0 20px;padding-left:20px;font-size:14px;line-height:1.7;color:#F9FAFB;">${steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>
<p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#F9FAFB;">${escapeHtml(expiry)}</p>
<p style="margin:0 0 6px;font-size:13px;color:#9CA3AF;">If the button doesn't work, copy this address into your browser:</p>
<p style="margin:0 0 20px;font-size:13px;line-height:1.5;word-break:break-all;"><a href="${link}" style="color:#3B82F6;">${link}</a></p>
<p style="margin:0;font-size:13px;line-height:1.6;color:#9CA3AF;">${escapeHtml(ignore)}</p>
</td></tr></table>
</td></tr></table>
</body>
</html>`;

  return { from: INVITATION_SENDER, to: [email.to], subject, html, text };
}

/**
 * Sends one invitation email. Reports sent only when Resend accepted the message; every other
 * outcome comes back as a reason, never as an exception, so the saved invitation is untouched.
 */
export async function deliverInvitationEmail(email: InvitationEmail): Promise<DeliveryResult> {
  const key = apiKey();
  if (!key) return { sent: false, reason: "not_configured" };
  if (!inviteSchema.shape.email.safeParse(email.to).success || /[\s,;<>]/.test(email.to)) {
    return { sent: false, reason: "invalid_recipient" };
  }
  let response: Response;
  try {
    response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(buildInvitationEmail(email)),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    console.error(`[invitation-email] request failed: ${error instanceof Error ? error.name : "unknown error"}`);
    return { sent: false, reason: "unavailable" };
  }
  if (response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const id = typeof body === "object" && body !== null ? (body as Record<string, unknown>)["id"] : undefined;
    if (typeof id === "string" && id) return { sent: true };
    console.error("[invitation-email] accepted without a message id");
    return { sent: false, reason: "unavailable" };
  }
  // Resend's error body names the problem (never the message content); keep it in the server log only.
  const detail = (await response.text().catch(() => "")).slice(0, 300);
  console.error(`[invitation-email] refused [${response.status}]: ${detail}`);
  if (response.status === 429 || response.status >= 500) return { sent: false, reason: "unavailable" };
  if (response.status === 422 && /\bto\b|recipient|email address/i.test(detail) && !/\bfrom\b|domain/i.test(detail)) {
    return { sent: false, reason: "invalid_recipient" };
  }
  return { sent: false, reason: "rejected" };
}
