// Server-only logic for the team directory, membership changes and invitations. Every query
// runs as the signed-in person, so row level security applies, and every function first
// confirms an active membership for the business ID it is given. The rules that matter
// (who may grant which role, the last owner, single-use invitations) are enforced by the
// database; the checks here only produce clearer messages.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";

import { roleLabels, type MembershipRole } from "./access";
import { isDemoBusiness, loadEmployees, requireActiveMembership } from "./business.server";
import { deliverInvitationEmail, invitationEmailReady, invitationLink } from "./invitation-email.server";
import {
  canManageMember,
  grantableRoles,
  invitationStatus,
  type AcceptResult,
  type EmailFailure,
  type InvitationLinkState,
  type InvitationPreview,
  type InviteInput,
  type InviteResult,
  type TeamData,
  type TeamInvitation,
  type TeamMember,
  type TeamMemberDetail,
  type TeamWriteResult,
} from "./team";

type Db = SupabaseClient<Database>;

const DEMO_READ_ONLY = "This is the demonstration workspace. Its team can't be changed.";
const MANAGERS_ONLY = "Only owners and office managers can manage the team.";
const NOT_ALLOWED = "You don't have permission to change this person.";
const OWNER_ONLY = "Only an owner can grant or change the owner role.";
const LAST_OWNER = "A business must keep at least one active owner. Make someone else an owner first.";
const SELF = "You can't change your own access. Ask another owner or office manager.";
const NOT_FOUND = "This person isn't on your team.";
const INVITATION_GONE = "This invitation is no longer open.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(what: string, error: { message: string }): never {
  console.error(`[team] ${what}: ${error.message}`);
  throw new Error(`Could not load ${what}.`);
}

/** A fresh, unguessable invitation token and the hash that is stored instead of it. */
export async function newInvitationToken(): Promise<{ token: string; hash: string }> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { token, hash };
}

async function loadMembers(db: Db, userId: string, businessId: string, onlyUserId?: string): Promise<TeamMember[]> {
  let query = db
    .from("memberships")
    .select("user_id, role, status, created_at")
    .eq("business_id", businessId)
    .order("created_at")
    .limit(1000);
  if (onlyUserId) query = query.eq("user_id", onlyUserId);
  const members = await query;
  if (members.error) fail("the team", members.error);
  const ids = members.data.map((row) => row.user_id);
  if (ids.length === 0) return [];
  const [profiles, assignments] = await Promise.all([
    db.from("profiles").select("id, full_name, email, phone").in("id", ids),
    db.from("job_assignments").select("user_id").eq("business_id", businessId).in("user_id", ids).limit(10000),
  ]);
  if (profiles.error) fail("the team", profiles.error);
  if (assignments.error) fail("the team", assignments.error);
  const byId = new Map(profiles.data.map((row) => [row.id, row]));
  const counts = new Map<string, number>();
  for (const row of assignments.data) counts.set(row.user_id, (counts.get(row.user_id) ?? 0) + 1);
  return members.data.map((row) => {
    const profile = byId.get(row.user_id);
    return {
      userId: row.user_id,
      name: profile?.full_name ?? profile?.email ?? "Team member",
      email: profile?.email ?? "",
      phone: profile?.phone ?? "",
      role: row.role,
      status: row.status,
      jobCount: counts.get(row.user_id) ?? 0,
      joinedAt: row.created_at,
      isYou: row.user_id === userId,
    };
  });
}

export async function loadTeam(db: Db, userId: string, businessId: string): Promise<TeamData> {
  const viewerRole = await requireActiveMembership(db, userId, businessId);
  const base = { viewerRole, emailReady: invitationEmailReady(), invitations: [] };
  if (isDemoBusiness(businessId)) {
    const demo = await loadEmployees(db, userId, businessId);
    return {
      ...base,
      isDemo: true,
      canManage: false,
      members: demo.employees.map((employee) => ({
        userId: employee.id,
        name: employee.name,
        email: "",
        phone: employee.phone,
        role: "field_employee",
        status: "active",
        jobCount: 0,
        joinedAt: "",
        isYou: false,
      })),
    };
  }
  // Field employees have no access to other employees' information.
  if (viewerRole === "field_employee") return { ...base, isDemo: false, canManage: false, members: [] };

  const [members, invitations] = await Promise.all([
    loadMembers(db, userId, businessId),
    db
      .from("invitations")
      .select("id, email, role, status, expires_at, created_at, invited_by")
      .eq("business_id", businessId)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);
  if (invitations.error) fail("the invitations", invitations.error);
  const names = new Map(members.map((member) => [member.userId, member.name]));
  const now = new Date();
  return {
    ...base,
    isDemo: false,
    canManage: true,
    members,
    invitations: invitations.data.map(
      (row): TeamInvitation => ({
        id: row.id,
        email: row.email,
        role: row.role,
        status: invitationStatus(row.status, row.expires_at, now),
        expiresAt: row.expires_at,
        createdAt: row.created_at,
        invitedBy: (row.invited_by && names.get(row.invited_by)) || "A former team member",
      }),
    ),
  };
}

export async function loadTeamMember(
  db: Db,
  userId: string,
  businessId: string,
  memberId: string,
): Promise<{ member: TeamMemberDetail | null }> {
  const viewerRole = await requireActiveMembership(db, userId, businessId);
  if (isDemoBusiness(businessId) || viewerRole === "field_employee" || !UUID.test(memberId)) return { member: null };
  const [member] = await loadMembers(db, userId, businessId, memberId);
  if (!member) return { member: null };
  const assignments = await db
    .from("job_assignments")
    .select("job_id")
    .eq("business_id", businessId)
    .eq("user_id", memberId)
    .limit(200);
  if (assignments.error) fail("this person's jobs", assignments.error);
  const jobIds = assignments.data.map((row) => row.job_id);
  const jobs =
    jobIds.length > 0
      ? await db
          .from("jobs")
          .select("id, job_number, title, status, scheduled_start")
          .eq("business_id", businessId)
          .in("id", jobIds)
          .order("job_number", { ascending: false })
      : { data: [], error: null };
  if (jobs.error) fail("this person's jobs", jobs.error);
  return {
    member: {
      ...member,
      roleChoices: canManageMember(viewerRole, member) ? grantableRoles(viewerRole) : [],
      jobs: jobs.data.map((row) => ({
        id: row.id,
        number: `J-${row.job_number}`,
        title: row.title,
        status: row.status,
        scheduledFor: row.scheduled_start ?? "",
      })),
    },
  };
}

/** Changes a member's role or status; the database has the final say on every rule. */
export async function updateMember(
  db: Db,
  userId: string,
  businessId: string,
  memberId: string,
  change: { role: MembershipRole } | { status: "active" | "inactive" },
): Promise<TeamWriteResult> {
  const viewerRole = await requireActiveMembership(db, userId, businessId);
  if (isDemoBusiness(businessId)) return { ok: false, message: DEMO_READ_ONLY };
  if (viewerRole === "field_employee") return { ok: false, message: MANAGERS_ONLY };
  if (memberId === userId) return { ok: false, message: SELF };
  const current = await db
    .from("memberships")
    .select("role")
    .eq("business_id", businessId)
    .eq("user_id", memberId)
    .maybeSingle();
  if (current.error) fail("this person", current.error);
  if (!current.data) return { ok: false, message: NOT_FOUND };
  const touchesOwner = current.data.role === "owner" || ("role" in change && change.role === "owner");
  if (touchesOwner && viewerRole !== "owner") return { ok: false, message: OWNER_ONLY };

  const updated = await db
    .from("memberships")
    .update(change)
    .eq("business_id", businessId)
    .eq("user_id", memberId)
    .select("id");
  if (updated.error) {
    if (updated.error.code === "23514") return { ok: false, message: LAST_OWNER };
    if (updated.error.code === "42501") return { ok: false, message: NOT_ALLOWED };
    fail("this change", updated.error);
  }
  return updated.data.length > 0 ? { ok: true } : { ok: false, message: NOT_ALLOWED };
}

function invitationError(code: string | undefined): string | null {
  switch (code) {
    case "TC001":
      return "This person is already on your team. Open them in the team list to change their access.";
    case "TC002":
      return "There is already an open invitation for this email address.";
    case "TC003":
    case "TC004":
      return INVITATION_GONE;
    case "42501":
      return "You don't have permission to do that.";
    case "22023":
      return "Enter a valid email address.";
    default:
      return null;
  }
}

async function emailInvitation(
  db: Db,
  userId: string,
  businessId: string,
  invitation: { id: string; email: string; role: MembershipRole; expiresAt: string },
  token: string,
  baseUrl: string | null,
): Promise<InviteResult> {
  const notSent = (reason: EmailFailure): InviteResult => ({ ok: true, emailed: false, invitationId: invitation.id, reason });
  if (!invitationEmailReady()) return notSent("not_configured");
  if (!baseUrl) return notSent("no_link");
  try {
    const [business, inviter] = await Promise.all([
      db.from("businesses").select("name").eq("id", businessId).maybeSingle(),
      db.from("profiles").select("full_name").eq("id", userId).maybeSingle(),
    ]);
    const result = await deliverInvitationEmail({
      to: invitation.email,
      businessName: business.data?.name ?? "a business",
      roleLabel: roleLabels[invitation.role],
      inviterName: inviter.data?.full_name ?? "A team member",
      link: invitationLink(baseUrl, token),
      expiresAt: invitation.expiresAt,
    });
    return result.sent ? { ok: true, emailed: true, invitationId: invitation.id } : notSent(result.reason);
  } catch (error) {
    console.error(`[team] invitation email failed: ${error instanceof Error ? error.name : "unknown error"}`);
    return notSent("unavailable");
  }
}

async function invitationGate(db: Db, userId: string, businessId: string) {
  const viewerRole = await requireActiveMembership(db, userId, businessId);
  if (isDemoBusiness(businessId)) return { viewerRole, refusal: DEMO_READ_ONLY };
  if (viewerRole === "field_employee") return { viewerRole, refusal: MANAGERS_ONLY };
  return { viewerRole, refusal: null };
}

export async function createInvitation(
  db: Db,
  userId: string,
  businessId: string,
  input: InviteInput,
  baseUrl: string | null = null,
): Promise<InviteResult> {
  const { viewerRole, refusal } = await invitationGate(db, userId, businessId);
  if (refusal) return { ok: false, message: refusal };
  if (!grantableRoles(viewerRole).includes(input.role)) return { ok: false, message: OWNER_ONLY };
  const { token, hash } = await newInvitationToken();
  const created = await db.rpc("create_invitation", {
    _business_id: businessId,
    _email: input.email,
    _role: input.role,
    _token_hash: hash,
  });
  if (created.error) {
    const message = invitationError(created.error.code);
    if (message) return { ok: false, message };
    fail("this invitation", created.error);
  }
  const invitationId = created.data;
  const row = await db.from("invitations").select("email, role, expires_at").eq("id", invitationId).maybeSingle();
  if (!row.data) return { ok: true, emailed: false, invitationId, reason: "unavailable" };
  return emailInvitation(
    db,
    userId,
    businessId,
    { id: invitationId, email: row.data.email, role: row.data.role, expiresAt: row.data.expires_at },
    token,
    baseUrl,
  );
}

/** Gives a pending or expired invitation a new link and a new expiry; the old link stops working. */
export async function renewInvitation(
  db: Db,
  userId: string,
  businessId: string,
  invitationId: string,
  baseUrl: string | null = null,
): Promise<InviteResult> {
  const { refusal } = await invitationGate(db, userId, businessId);
  if (refusal) return { ok: false, message: refusal };
  // Read through row level security first, so an ID from another business is simply not found.
  const row = await db
    .from("invitations")
    .select("email, role")
    .eq("id", invitationId)
    .eq("business_id", businessId)
    .maybeSingle();
  if (row.error) fail("this invitation", row.error);
  if (!row.data) return { ok: false, message: INVITATION_GONE };
  const { token, hash } = await newInvitationToken();
  const renewed = await db.rpc("renew_invitation", { _invitation_id: invitationId, _token_hash: hash });
  if (renewed.error) {
    const message = invitationError(renewed.error.code);
    if (message) return { ok: false, message: renewed.error.code === "42501" ? OWNER_ONLY : message };
    fail("this invitation", renewed.error);
  }
  return emailInvitation(db, userId, businessId, { id: invitationId, ...row.data, expiresAt: renewed.data }, token, baseUrl);
}

export async function cancelInvitation(
  db: Db,
  userId: string,
  businessId: string,
  invitationId: string,
): Promise<TeamWriteResult> {
  const { refusal } = await invitationGate(db, userId, businessId);
  if (refusal) return { ok: false, message: refusal };
  const row = await db.from("invitations").select("id").eq("id", invitationId).eq("business_id", businessId).maybeSingle();
  if (row.error) fail("this invitation", row.error);
  if (!row.data) return { ok: false, message: INVITATION_GONE };
  const cancelled = await db.rpc("cancel_invitation", { _invitation_id: invitationId });
  if (cancelled.error) {
    const message = invitationError(cancelled.error.code);
    if (message) return { ok: false, message: cancelled.error.code === "42501" ? OWNER_ONLY : message };
    fail("this invitation", cancelled.error);
  }
  return { ok: true };
}

const LINK_STATES: InvitationLinkState[] = [
  "valid", "invalid", "wrong_account", "used", "cancelled", "expired", "withdrawn", "already_member", "membership_off",
];
const text = (value: unknown) => (typeof value === "string" ? value : "");
const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>)[key] : undefined;

/** What the signed-in person would be joining. The database answers only for their own email. */
export async function previewInvitation(db: Db, token: string): Promise<InvitationPreview> {
  const result = await db.rpc("preview_invitation", { _token: token });
  if (result.error) fail("this invitation", result.error);
  const state = LINK_STATES.find((known) => known === field(result.data, "state")) ?? "invalid";
  const role = text(field(result.data, "role"));
  return {
    state,
    businessName: text(field(result.data, "businessName")),
    role: role === "owner" || role === "office_manager" || role === "field_employee" ? role : null,
    email: text(field(result.data, "email")),
    expiresAt: text(field(result.data, "expiresAt")),
  };
}

/** Accepts an invitation for the signed-in person. The database creates the membership, once. */
export async function acceptInvitation(db: Db, token: string): Promise<AcceptResult> {
  const result = await db.rpc("accept_invitation", { _token: token });
  if (result.error) fail("this invitation", result.error);
  const state = text(field(result.data, "state"));
  const businessId = text(field(result.data, "businessId"));
  if (state === "accepted" && businessId) return { state: "accepted", businessId };
  const refused = LINK_STATES.find((known) => known === state);
  return { state: refused && refused !== "valid" && refused !== "already_member" ? refused : "invalid" };
}
