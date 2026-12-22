// The one place invitation emails leave from. Email delivery is not configured for this
// project yet, so nothing is sent and callers are told so; no screen may claim otherwise.
// Once a sender domain is set up, send the invitation here (to the invited address only,
// with the link built from the token) and make invitationEmailReady() report it.

export interface InvitationEmail {
  to: string;
  businessName: string;
  roleLabel: string;
  inviterName: string;
  /** The app path that opens the invitation, e.g. /invite/<token>. Never logged or returned. */
  path: string;
  expiresAt: string;
}

export function invitationEmailReady(): boolean {
  return false;
}

export async function deliverInvitationEmail(_email: InvitationEmail): Promise<{ sent: boolean }> {
  return { sent: false };
}
