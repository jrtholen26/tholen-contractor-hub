// Remembers an invitation link while its recipient signs in or creates an account (the
// confirmation email may open in another tab, hence localStorage). The token is useless to
// anyone but the invited email address, and is cleared once the invitation is settled.
import { invitationTokenSchema } from "@/lib/data/team";

const KEY = "tch.pending-invitation";

export function getPendingInvitation(): string | null {
  try {
    const parsed = invitationTokenSchema.safeParse(window.localStorage.getItem(KEY));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function setPendingInvitation(token: string) {
  try {
    window.localStorage.setItem(KEY, token);
  } catch {
    // Storage blocked: the person opens the invitation link again after signing in.
  }
}

export function clearPendingInvitation() {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
