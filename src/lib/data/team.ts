// Team directory and invitations: shapes, validation and filters. Client-safe.
import { z } from "zod";

import type { MembershipRole, MembershipStatus } from "./access";
import type { CustomerJob } from "./types";

export const ROLES = ["owner", "office_manager", "field_employee"] as const;
export const INVITATION_DAYS = 7;

export interface TeamMember {
  userId: string;
  name: string;
  email: string;
  phone: string;
  role: MembershipRole;
  status: MembershipStatus;
  /** Jobs this person is assigned to, including finished ones. */
  jobCount: number;
  joinedAt: string;
  isYou: boolean;
}

export type InvitationStatus = "pending" | "accepted" | "expired" | "cancelled";

export interface TeamInvitation {
  id: string;
  email: string;
  role: MembershipRole;
  status: InvitationStatus;
  expiresAt: string;
  createdAt: string;
  invitedBy: string;
}

export interface TeamData {
  isDemo: boolean;
  viewerRole: MembershipRole;
  /** False for field employees, who get no team list at all. */
  canManage: boolean;
  /** Whether invitation emails can actually be delivered. */
  emailReady: boolean;
  members: TeamMember[];
  invitations: TeamInvitation[];
}

export interface TeamMemberDetail extends TeamMember {
  jobs: CustomerJob[];
  /** Roles the viewer may give this person; empty when the viewer may not change them. */
  roleChoices: MembershipRole[];
}

export type TeamWriteResult = { ok: true } | { ok: false; message: string };
export type InviteResult = { ok: true; emailed: boolean } | { ok: false; message: string };

/** What an invitation link means for the signed-in person opening it. */
export type InvitationLinkState =
  | "valid"
  | "invalid"
  | "wrong_account"
  | "used"
  | "cancelled"
  | "expired"
  | "withdrawn"
  | "already_member"
  | "membership_off";

export interface InvitationPreview {
  state: InvitationLinkState;
  businessName: string;
  role: MembershipRole | null;
  email: string;
  expiresAt: string;
}

export type AcceptResult = { state: "accepted"; businessId: string } | { state: Exclude<InvitationLinkState, "valid" | "already_member"> };

export const inviteSchema = z.object({
  email: z.string().trim().min(1, "Enter an email address.").email("Enter a valid email address.").max(254),
  role: z.enum(ROLES),
});
export type InviteInput = z.infer<typeof inviteSchema>;

export const invitationTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{20,200}$/);

/** Roles a person may hand out: owners any, office managers everything but owner, others none. */
export function grantableRoles(viewer: MembershipRole): MembershipRole[] {
  if (viewer === "owner") return [...ROLES];
  return viewer === "office_manager" ? ["office_manager", "field_employee"] : [];
}

/** Whether the viewer may change this member at all. Nobody changes their own access. */
export function canManageMember(viewer: MembershipRole, target: { role: MembershipRole; isYou: boolean }) {
  if (target.isYou) return false;
  return viewer === "owner" || (viewer === "office_manager" && target.role !== "owner");
}

/** A pending invitation past its expiry counts as expired, whatever is stored. */
export function invitationStatus(status: InvitationStatus, expiresAt: string, now: Date = new Date()): InvitationStatus {
  return status === "pending" && new Date(expiresAt).getTime() <= now.getTime() ? "expired" : status;
}

export type TeamRoleFilter = "all" | MembershipRole;
export type TeamStatusFilter = "all" | "active" | "inactive";

export const toRoleFilter = (value: string | undefined): TeamRoleFilter =>
  ROLES.find((role) => role === value) ?? "all";
/** The directory opens on active people. */
export const toTeamStatusFilter = (value: string | undefined): TeamStatusFilter =>
  value === "all" || value === "inactive" ? value : "active";

export function filterTeam(
  members: TeamMember[],
  query: string,
  role: TeamRoleFilter,
  status: TeamStatusFilter,
): TeamMember[] {
  const needle = query.trim().toLowerCase();
  return members.filter((member) => {
    if (role !== "all" && member.role !== role) return false;
    if (status === "active" && member.status !== "active") return false;
    if (status === "inactive" && member.status === "active") return false;
    if (needle === "") return true;
    return [member.name, member.email, member.phone].some((value) => value.toLowerCase().includes(needle));
  });
}
