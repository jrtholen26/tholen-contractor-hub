import { describe, expect, it } from "vitest";

import { decideAccess, type MembershipSummary } from "@/lib/data/access";

const membership = (businessId: string, status: MembershipSummary["status"]): MembershipSummary => ({
  businessId,
  businessName: status === "active" ? `Business ${businessId}` : null,
  role: "owner",
  status,
});

describe("where a signed-in person goes", () => {
  it("sends someone with no membership to onboarding", () => {
    expect(decideAccess([], null)).toEqual({ kind: "onboarding" });
  });

  it("does not count invited or inactive memberships", () => {
    const decision = decideAccess([membership("a", "inactive"), membership("b", "invited")], "a");
    expect(decision).toEqual({ kind: "onboarding" });
  });

  it("enters directly with exactly one active membership", () => {
    const decision = decideAccess([membership("a", "active"), membership("b", "inactive")], null);
    expect(decision).toEqual({ kind: "enter", membership: membership("a", "active") });
  });

  it("asks which business when there are several, never picking one itself", () => {
    const both = [membership("a", "active"), membership("b", "active")];
    expect(decideAccess(both, null)).toEqual({ kind: "select", options: both });
    expect(decideAccess(both, "not-a-member")).toEqual({ kind: "select", options: both });
  });

  it("honours a remembered choice only while that membership is active", () => {
    const both = [membership("a", "active"), membership("b", "active")];
    expect(decideAccess(both, "b")).toEqual({ kind: "enter", membership: membership("b", "active") });
    const lapsed = [membership("a", "active"), membership("b", "inactive"), membership("c", "active")];
    expect(decideAccess(lapsed, "b").kind).toBe("select");
  });
});
