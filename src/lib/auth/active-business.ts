// Remembers which business a person with several memberships chose. This is only a
// preference: the server checks the membership on every request, so a stale or forged
// value grants nothing.
const KEY = "tch.active-business";

export function getActiveBusinessId(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setActiveBusinessId(businessId: string) {
  try {
    window.localStorage.setItem(KEY, businessId);
  } catch {
    // Storage blocked: the person is simply asked again next time.
  }
}

export function clearActiveBusinessId() {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
