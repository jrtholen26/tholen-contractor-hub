// Remembers, for this browser tab only, that the session was opened by a password-reset
// link. The reset link returns with "type=recovery" in the address; it is read here as the
// app starts, before the sign-in client removes it from the address bar.
const KEY = "tch.password-recovery";

function mark() {
  try {
    window.sessionStorage.setItem(KEY, "1");
  } catch {
    // Storage blocked: the reset page falls back to the token's own record.
  }
}

if (typeof window !== "undefined") {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  if (params.get("type") === "recovery" && params.get("access_token")) mark();
}

export const markPasswordRecovery = mark;

export function isPasswordRecovery(): boolean {
  try {
    return window.sessionStorage.getItem(KEY) === "1";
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
