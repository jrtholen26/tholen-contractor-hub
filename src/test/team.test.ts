import { describe, expect, it } from "vitest";

import {
  canManageMember,
  filterTeam,
  grantableRoles,
  invitationStatus,
  invitationTokenSchema,
  inviteSchema,
  toTeamStatusFilter,
  type TeamMember,
} from "@/lib/data/team";
import { newInvitationToken } from "@/lib/data/team.server";

const member = (over: Partial<TeamMember>): TeamMember => ({
  userId: "u",
  name: "Dana Ortiz",
  email: "dana@example.com",
  phone: "(555) 010-0101",
  role: "field_employee",
  status: "active",
  jobCount: 0,
  joinedAt: "2026-01-01T00:00:00Z",
  isYou: false,
  ...over,
});

describe("team rules", () => {
  it("only owners may grant the owner role; field employees grant nothing", () => {
    expect(grantableRoles("owner")).toEqual(["owner", "office_manager", "field_employee"]);
    expect(grantableRoles("office_manager")).toEqual(["office_manager", "field_employee"]);
    expect(grantableRoles("field_employee")).toEqual([]);
  });

  it("office managers cannot manage owners, and nobody manages themselves", () => {
    expect(canManageMember("owner", { role: "owner", isYou: false })).toBe(true);
    expect(canManageMember("office_manager", { role: "owner", isYou: false })).toBe(false);
    expect(canManageMember("office_manager", { role: "field_employee", isYou: false })).toBe(true);
    expect(canManageMember("owner", { role: "owner", isYou: true })).toBe(false);
    expect(canManageMember("field_employee", { role: "field_employee", isYou: false })).toBe(false);
  });

  it("a pending invitation past its expiry shows as expired", () => {
    const now = new Date("2026-06-10T12:00:00Z");
    expect(invitationStatus("pending", "2026-06-10T12:00:01Z", now)).toBe("pending");
    expect(invitationStatus("pending", "2026-06-10T12:00:00Z", now)).toBe("expired");
    expect(invitationStatus("accepted", "2026-06-01T00:00:00Z", now)).toBe("accepted");
    expect(invitationStatus("cancelled", "2026-06-01T00:00:00Z", now)).toBe("cancelled");
  });

  it("the directory opens on active people and filters by search, role and status", () => {
    const team = [
      member({ userId: "1", name: "Dana Ortiz" }),
      member({ userId: "2", name: "Sam Reed", email: "sam@example.com", role: "office_manager" }),
      member({ userId: "3", name: "Lee Park", email: "lee@example.com", status: "inactive" }),
    ];
    const ids = (list: TeamMember[]) => list.map((item) => item.userId);
    expect(toTeamStatusFilter(undefined)).toBe("active");
    expect(ids(filterTeam(team, "", "all", "active"))).toEqual(["1", "2"]);
    expect(ids(filterTeam(team, "", "all", "inactive"))).toEqual(["3"]);
    expect(ids(filterTeam(team, "", "all", "all"))).toEqual(["1", "2", "3"]);
    expect(ids(filterTeam(team, "", "office_manager", "all"))).toEqual(["2"]);
    expect(ids(filterTeam(team, "LEE@", "all", "all"))).toEqual(["3"]);
    expect(ids(filterTeam(team, "nobody", "all", "all"))).toEqual([]);
  });

  it("an invitation needs a valid email and a known role", () => {
    expect(inviteSchema.safeParse({ email: " crew@example.com ", role: "field_employee" }).success).toBe(true);
    expect(inviteSchema.safeParse({ email: "not-an-email", role: "field_employee" }).success).toBe(false);
    expect(inviteSchema.safeParse({ email: "crew@example.com", role: "admin" }).success).toBe(false);
  });

  it("invitation tokens are long, different every time, and stored only as a hash", async () => {
    const first = await newInvitationToken();
    const second = await newInvitationToken();
    expect(first.token).not.toBe(second.token);
    expect(first.token.length).toBeGreaterThanOrEqual(43);
    expect(invitationTokenSchema.safeParse(first.token).success).toBe(true);
    expect(first.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(first.hash).not.toContain(first.token);
    expect(invitationTokenSchema.safeParse("short").success).toBe(false);
  });
});
