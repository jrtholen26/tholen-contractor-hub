// Remembers, for this browser tab only, which session a password-reset link opened. The
// reset link returns with "type=recovery" and the new session's token in the address; the
// token's session ID is read here as the app starts, before the sign-in client removes it
// from the address bar. Only the session ID is kept, and the reset form opens only when it
// matches the current session, so a hand-typed address cannot unlock it for another session.
const KEY = "tch.password-recovery";

export interface TokenClaims {
  session_id?: string;
  amr?: { method?: string }[];
}

export function readTokenClaims(accessToken: string): TokenClaims {
  try {
    const payload = accessToken.split(".")[1] ?? "";
    return JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) as TokenClaims;
  } catch {
    return {};
  }
}

/** Records the session of this access token as one opened by a reset link. */
export function markPasswordRecovery(accessToken: string | undefined) {
  const sessionId = accessToken ? readTokenClaims(accessToken).session_id : undefined;
  if (!sessionId) return;
  try {
    window.sessionStorage.setItem(KEY, sessionId);
  } catch {
    // Storage blocked: the reset page falls back to the token's own record.
  }
}

if (typeof window !== "undefined") {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  if (params.get("type") === "recovery") markPasswordRecovery(params.get("access_token") ?? undefined);
}

/** True only when the current session is the one a reset link opened. */
export function isPasswordRecovery(currentAccessToken: string): boolean {
  const claims = readTokenClaims(currentAccessToken);
  if ((claims.amr ?? []).some((entry) => entry.method === "recovery")) return true;
  try {
    const stored = window.sessionStorage.getItem(KEY);
    return Boolean(stored) && stored === claims.session_id;
  } catch {
    return false;
  }
}

export function clearPasswordRecovery() {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
