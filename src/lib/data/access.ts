// Who the signed-in person is and which businesses they belong to. Client-safe.

export type MembershipRole = "owner" | "office_manager" | "field_employee";
export type MembershipStatus = "active" | "invited" | "inactive";

export interface MembershipSummary {
  businessId: string;
  /** Null when the membership is not active: the business itself is not readable then. */
  businessName: string | null;
  role: MembershipRole;
  status: MembershipStatus;
}

export interface AccessContext {
  user: { id: string; email: string; name: string };
  memberships: MembershipSummary[];
}

export type AccessDecision =
  | { kind: "onboarding" }
  | { kind: "select"; options: MembershipSummary[] }
  | { kind: "enter"; membership: MembershipSummary };

export const roleLabels: Record<MembershipRole, string> = {
  owner: "Owner",
  office_manager: "Office manager",
  field_employee: "Field employee",
};

export function activeMemberships(memberships: MembershipSummary[]) {
  return memberships.filter((membership) => membership.status === "active");
}

/**
 * Where a signed-in person goes. Only active memberships count. One active membership
 * enters directly; several need an explicit choice, and a remembered choice is honoured
 * only while it is still one of the active memberships. Never picks one arbitrarily.
 */
export function decideAccess(
  memberships: MembershipSummary[],
  preferredBusinessId: string | null,
): AccessDecision {
  const active = activeMemberships(memberships);
  const only = active[0];
  if (!only) return { kind: "onboarding" };
  if (active.length === 1) return { kind: "enter", membership: only };
  const preferred = active.find((membership) => membership.businessId === preferredBusinessId);
  return preferred ? { kind: "enter", membership: preferred } : { kind: "select", options: active };
}
