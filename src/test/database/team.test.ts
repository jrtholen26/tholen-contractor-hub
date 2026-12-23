// @vitest-environment node
//
// Live tests for team management and invitations. They call the same server-side helpers the
// app's server functions call, with database clients built as the server builds them
// (publishable key plus the signed-in person's token), so row level security and the
// invitation functions apply. Two businesses and eight accounts are created, then removed.
//
// Needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY in the
// environment; without them the whole suite is skipped.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { Database } from "@/integrations/supabase/types";
import type { MembershipRole } from "@/lib/data/access";
import { loadJobs, registerBusinessOnce, saveCustomer, saveJob } from "@/lib/data/business.server";
import { emptyCustomer } from "@/lib/data/customers";
import { emptyAddress } from "@/lib/data/jobs";
import {
  acceptInvitation,
  cancelInvitation,
  createInvitation,
  loadTeam,
  loadTeamMember,
  newInvitationToken,
  previewInvitation,
  renewInvitation,
  updateMember,
} from "@/lib/data/team.server";

const url = process.env["SUPABASE_URL"];
const publishableKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const configured = Boolean(url && publishableKey && serviceKey);

type Db = SupabaseClient<Database>;
const NAMES = ["ownerA", "managerA", "fieldA", "invitee", "stranger", "late", "mailed", "ownerB"] as const;
type UserName = (typeof NAMES)[number];
interface TestUser { id: string; db: Db; email: string }

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const runId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const business = (name: string) => ({
  name,
  businessType: "Plumbing" as const,
  email: "",
  phone: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  postalCode: "",
});

describe.skipIf(!configured)("team management and invitations", () => {
  let admin: Db;
  const users = {} as Record<UserName, TestUser>;
  let businessA = "";
  let businessB = "";

  /** Creates an invitation the way the server does, keeping the token an email would carry. */
  const invite = async (by: TestUser, email: string, role: MembershipRole, businessId = businessA) => {
    const { token, hash } = await newInvitationToken();
    const created = await by.db.rpc("create_invitation", {
      _business_id: businessId,
      _email: email,
      _role: role,
      _token_hash: hash,
    });
    return { token, id: created.data, error: created.error };
  };
  const membershipsOf = async (userId: string) => {
    const result = await admin.from("memberships").select("business_id, role, status").eq("user_id", userId);
    if (result.error) throw result.error;
    return result.data;
  };
  const team = async (as: TestUser, businessId = businessA) => loadTeam(as.db, as.id, businessId);

  beforeAll(async () => {
    admin = createClient<Database>(url!, serviceKey!, options);
    for (const name of NAMES) {
      const email = `hub-team-${runId}-${name.toLowerCase()}@example.com`;
      const password = `Pw-${runId}-${Math.random().toString(36).slice(2)}!`;
      const created = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: `Test ${name}` },
      });
      if (created.error) throw created.error;
      const signedIn = await createClient(url!, publishableKey!, options).auth.signInWithPassword({ email, password });
      if (signedIn.error) throw signedIn.error;
      const db = createClient<Database>(url!, publishableKey!, {
        ...options,
        global: { headers: { Authorization: `Bearer ${signedIn.data.session.access_token}` } },
      });
      users[name] = { id: created.data.user.id, db, email };
    }
    businessA = (await registerBusinessOnce(users.ownerA.db, users.ownerA.id, business(`Team A ${runId}`))).businessId;
    businessB = (await registerBusinessOnce(users.ownerB.db, users.ownerB.id, business(`Team B ${runId}`))).businessId;
    const added = await admin.from("memberships").insert([
      { business_id: businessA, user_id: users.managerA.id, role: "office_manager", status: "active" },
      { business_id: businessA, user_id: users.fieldA.id, role: "field_employee", status: "active" },
    ]);
    if (added.error) throw added.error;
    const { db, id } = users.ownerA;
    const customer = await saveCustomer(db, id, businessA, { ...emptyCustomer, name: "Joan Hartwell" });
    if (!customer.ok) throw new Error(customer.message);
    const job = await saveJob(db, id, businessA, {
      title: "Drain repair",
      customerId: customer.id,
      description: "",
      status: "scheduled",
      priority: "normal",
      ...emptyAddress,
      scheduledStart: null,
      scheduledEnd: null,
      assigneeIds: [users.fieldA.id],
    });
    if (!job.ok) throw new Error(job.message);
  }, 120_000);

  afterAll(async () => {
    if (!admin) return;
    const businessIds = [businessA, businessB].filter(Boolean);
    if (businessIds.length > 0) {
      expect((await admin.from("businesses").delete().in("id", businessIds)).error).toBeNull();
    }
    for (const user of Object.values(users)) {
      expect((await admin.auth.admin.deleteUser(user.id)).error).toBeNull();
    }
  }, 120_000);

  it("directory: managers see their own team with roles, status and job counts; nobody else does", async () => {
    const mine = await team(users.ownerA);
    expect(mine).toMatchObject({ isDemo: false, canManage: true, viewerRole: "owner", emailReady: false });
    expect(mine.members.map((member) => [member.name, member.role, member.status, member.jobCount, member.isYou])).toEqual([
      ["Test ownerA", "owner", "active", 0, true],
      ["Test managerA", "office_manager", "active", 0, false],
      ["Test fieldA", "field_employee", "active", 1, false],
    ]);
    expect(mine.members[2]?.email).toBe(users.fieldA.email);

    const field = await team(users.fieldA);
    expect(field).toMatchObject({ canManage: false, members: [], invitations: [] });
    expect((await loadTeamMember(users.fieldA.db, users.fieldA.id, businessA, users.managerA.id)).member).toBeNull();

    const other = await team(users.ownerB, businessB);
    expect(other.members.map((member) => member.name)).toEqual(["Test ownerB"]);
    await expect(team(users.ownerB, businessA)).rejects.toThrow(/Forbidden/);
    expect((await loadTeamMember(users.ownerB.db, users.ownerB.id, businessB, users.fieldA.id)).member).toBeNull();

    const detail = (await loadTeamMember(users.managerA.db, users.managerA.id, businessA, users.fieldA.id)).member;
    expect(detail?.jobs.map((job) => job.title)).toEqual(["Drain repair"]);
    expect(detail?.roleChoices).toEqual(["office_manager", "field_employee"]);
    const owner = (await loadTeamMember(users.managerA.db, users.managerA.id, businessA, users.ownerA.id)).member;
    expect(owner?.roleChoices).toEqual([]);
  });

  it("role changes: owners change anyone, office managers never grant or touch owner, others nothing", async () => {
    const { ownerA, managerA, fieldA, ownerB } = users;
    const change = (by: TestUser, target: TestUser, role: MembershipRole, businessId = businessA) =>
      updateMember(by.db, by.id, businessId, target.id, { role });

    expect(await change(managerA, fieldA, "owner")).toMatchObject({ ok: false });
    expect(await change(managerA, ownerA, "field_employee")).toMatchObject({ ok: false });
    expect(await change(fieldA, managerA, "field_employee")).toMatchObject({ ok: false });
    expect(await change(managerA, managerA, "field_employee")).toMatchObject({ ok: false });
    expect(await change(ownerB, fieldA, "office_manager", businessB)).toMatchObject({ ok: false });
    await expect(change(ownerB, fieldA, "office_manager")).rejects.toThrow(/Forbidden/);
    // The database refuses the same things when asked directly.
    const direct = await managerA.db
      .from("memberships")
      .update({ role: "owner" })
      .eq("business_id", businessA)
      .eq("user_id", fieldA.id)
      .select("id");
    expect(direct.data ?? []).toHaveLength(0);
    const crossBusiness = await ownerB.db
      .from("memberships")
      .update({ role: "office_manager" })
      .eq("business_id", businessA)
      .select("id");
    expect(crossBusiness.data ?? []).toHaveLength(0);
    expect((await membershipsOf(fieldA.id))[0]).toMatchObject({ role: "field_employee", business_id: businessA });
    expect((await membershipsOf(ownerA.id))[0]?.role).toBe("owner");

    expect(await change(managerA, fieldA, "office_manager")).toEqual({ ok: true });
    expect(await change(ownerA, fieldA, "field_employee")).toEqual({ ok: true });
  });

  it("deactivation: access ends at once, assignments and history stay, reactivation restores access", async () => {
    const { managerA, fieldA } = users;
    expect((await loadJobs(fieldA.db, fieldA.id, businessA)).jobs).toHaveLength(1);
    expect(await updateMember(managerA.db, managerA.id, businessA, fieldA.id, { status: "inactive" })).toEqual({ ok: true });
    await expect(loadJobs(fieldA.db, fieldA.id, businessA)).rejects.toThrow(/Forbidden/);
    for (const table of ["businesses", "jobs", "customers", "job_assignments"] as const) {
      expect((await fieldA.db.from(table).select("id")).data).toEqual([]);
    }
    const kept = await admin.from("job_assignments").select("id").eq("user_id", fieldA.id);
    expect(kept.data).toHaveLength(1);
    const listed = (await team(managerA)).members.find((member) => member.userId === fieldA.id);
    expect(listed).toMatchObject({ status: "inactive", jobCount: 1 });

    expect(await updateMember(managerA.db, managerA.id, businessA, fieldA.id, { status: "active" })).toEqual({ ok: true });
    expect((await loadJobs(fieldA.db, fieldA.id, businessA)).jobs).toHaveLength(1);
  });

  it("last owner: a business can never be left without an active owner", async () => {
    const { ownerA, managerA } = users;
    expect(await updateMember(ownerA.db, ownerA.id, businessA, ownerA.id, { status: "inactive" })).toMatchObject({ ok: false });
    for (const change of [{ status: "inactive" as const }, { role: "field_employee" as const }]) {
      const direct = await ownerA.db.from("memberships").update(change).eq("business_id", businessA).eq("user_id", ownerA.id).select("id");
      expect(direct.error?.code).toBe("23514");
    }
    // With a second owner the first may step down; the one left is then protected.
    expect(await updateMember(ownerA.db, ownerA.id, businessA, managerA.id, { role: "owner" })).toEqual({ ok: true });
    expect(await updateMember(managerA.db, managerA.id, businessA, ownerA.id, { status: "inactive" })).toEqual({ ok: true });
    const last = await managerA.db.from("memberships").update({ role: "office_manager" }).eq("business_id", businessA).eq("user_id", managerA.id).select("id");
    expect(last.error?.code).toBe("23514");
    expect(await updateMember(managerA.db, managerA.id, businessA, ownerA.id, { status: "active" })).toEqual({ ok: true });
    expect(await updateMember(ownerA.db, ownerA.id, businessA, managerA.id, { role: "office_manager" })).toEqual({ ok: true });
  });

  it("inviting: authority, duplicates and existing members are checked; the token is never readable", async () => {
    const { ownerA, managerA, fieldA, ownerB, invitee } = users;
    const email = invitee.email;
    expect(await createInvitation(ownerA.db, ownerA.id, businessA, { email: email.toUpperCase(), role: "field_employee" })).toMatchObject({
      ok: true,
      emailed: false, // tests run without the email key, and the result says so
      reason: "not_configured",
    });
    const stored = await admin.from("invitations").select("*").eq("business_id", businessA).eq("email", email).single();
    expect(stored.data).toMatchObject({ status: "pending", role: "field_employee", invited_by: ownerA.id });
    expect(stored.data?.token_hash).toMatch(/^[0-9a-f]{64}$/);
    const days = (new Date(stored.data!.expires_at).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThanOrEqual(7);

    // Duplicate, existing member, and role escalation.
    expect(await createInvitation(managerA.db, managerA.id, businessA, { email, role: "field_employee" })).toMatchObject({
      ok: false,
      message: expect.stringContaining("already an open invitation"),
    });
    expect(await createInvitation(ownerA.db, ownerA.id, businessA, { email: fieldA.email, role: "field_employee" })).toMatchObject({
      ok: false,
      message: expect.stringContaining("already on your team"),
    });
    expect(await createInvitation(managerA.db, managerA.id, businessA, { email: users.late.email, role: "owner" })).toMatchObject({ ok: false });
    expect(await createInvitation(fieldA.db, fieldA.id, businessA, { email: users.late.email, role: "field_employee" })).toMatchObject({ ok: false });
    await expect(createInvitation(ownerB.db, ownerB.id, businessA, { email: users.late.email, role: "field_employee" })).rejects.toThrow(/Forbidden/);
    // The same refusals straight from the database.
    expect((await invite(managerA, users.late.email, "owner")).error?.code).toBe("42501");
    expect((await invite(fieldA, users.late.email, "field_employee")).error?.code).toBe("42501");
    expect((await invite(ownerB, users.late.email, "field_employee")).error?.code).toBe("42501");
    expect((await invite(ownerA, email, "office_manager")).error?.code).toBe("TC002");

    // Nobody reads the token hash or writes invitations directly.
    expect((await ownerA.db.from("invitations").select("token_hash")).error).not.toBeNull();
    expect((await ownerA.db.from("invitations").select("*")).error).not.toBeNull();
    const hash = (await newInvitationToken()).hash;
    const insert = await ownerA.db.from("invitations").insert({
      business_id: businessA, email: "direct@example.com", token_hash: hash, expires_at: new Date(Date.now() + 1e9).toISOString(),
    });
    expect(insert.error).not.toBeNull();
    expect((await ownerA.db.from("invitations").update({ role: "owner" }).eq("id", stored.data!.id)).error).not.toBeNull();
    expect((await ownerA.db.from("invitations").delete().eq("id", stored.data!.id)).error).not.toBeNull();

    // Visibility: this business's managers only.
    expect((await team(managerA)).invitations).toMatchObject([{ email, role: "field_employee", status: "pending", invitedBy: "Test ownerA" }]);
    expect((await team(ownerB, businessB)).invitations).toEqual([]);
    const columns = "id, email";
    expect((await ownerB.db.from("invitations").select(columns)).data).toEqual([]);
    expect((await fieldA.db.from("invitations").select(columns)).data).toEqual([]);
    expect((await invitee.db.from("invitations").select(columns)).data).toEqual([]);
    // Nothing is granted until acceptance.
    expect(await membershipsOf(invitee.id)).toEqual([]);
  });

  it("accepting: only the invited person, only once, only into the inviting business and role", async () => {
    const { ownerA, invitee, stranger } = users;
    const pending = (await team(ownerA)).invitations[0]!;
    // The emailed link is the only place the token exists, so give this invitation a known one.
    const { token, hash } = await newInvitationToken();
    expect((await ownerA.db.rpc("renew_invitation", { _invitation_id: pending.id, _token_hash: hash })).error).toBeNull();

    expect(await previewInvitation(invitee.db, "x".repeat(43))).toMatchObject({ state: "invalid", businessName: "" });
    expect(await previewInvitation(stranger.db, token)).toEqual({
      state: "wrong_account", businessName: "", role: null, email: "", expiresAt: "",
    });
    expect(await acceptInvitation(stranger.db, token)).toEqual({ state: "wrong_account" });
    expect(await acceptInvitation(users.ownerB.db, token)).toEqual({ state: "wrong_account" });
    expect(await membershipsOf(stranger.id)).toEqual([]);

    expect(await previewInvitation(invitee.db, token)).toMatchObject({
      state: "valid", businessName: `Team A ${runId}`, role: "field_employee", email: invitee.email,
    });
    expect(await membershipsOf(invitee.id)).toEqual([]); // looking is not joining
    expect(await acceptInvitation(invitee.db, token)).toEqual({ state: "accepted", businessId: businessA });
    expect(await membershipsOf(invitee.id)).toEqual([{ business_id: businessA, role: "field_employee", status: "active" }]);

    expect(await acceptInvitation(invitee.db, token)).toEqual({ state: "used" });
    expect(await previewInvitation(invitee.db, token)).toMatchObject({ state: "used" });
    expect(await membershipsOf(invitee.id)).toHaveLength(1);
    expect((await team(ownerA)).invitations[0]).toMatchObject({ status: "accepted" });
    expect(await renewInvitation(ownerA.db, ownerA.id, businessA, pending.id)).toMatchObject({ ok: false });
    expect(await cancelInvitation(ownerA.db, ownerA.id, businessA, pending.id)).toMatchObject({ ok: false });
  });

  it("expiry, renewal and cancellation: closed invitations are refused, and a renewed link replaces the old one", async () => {
    const { ownerA, managerA, stranger, ownerB } = users;
    const first = await invite(managerA, stranger.email, "office_manager");
    expect(first.error).toBeNull();
    expect((await admin.from("invitations").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", first.id!)).error).toBeNull();
    expect(await previewInvitation(stranger.db, first.token)).toMatchObject({ state: "expired" });
    expect(await acceptInvitation(stranger.db, first.token)).toEqual({ state: "expired" });
    expect((await team(ownerA)).invitations.find((item) => item.id === first.id)?.status).toBe("expired");

    // Renewing gives a new link and expiry; the old link stops working.
    expect(await renewInvitation(managerA.db, managerA.id, businessA, first.id!)).toMatchObject({ ok: true, emailed: false });
    expect(await previewInvitation(stranger.db, first.token)).toMatchObject({ state: "invalid" });
    expect((await team(ownerA)).invitations.find((item) => item.id === first.id)?.status).toBe("pending");

    // Another business can neither see nor cancel it.
    expect(await cancelInvitation(ownerB.db, ownerB.id, businessB, first.id!)).toMatchObject({ ok: false });
    expect((await ownerB.db.rpc("cancel_invitation", { _invitation_id: first.id! })).error?.code).toBe("TC003");
    expect((await ownerB.db.rpc("renew_invitation", { _invitation_id: first.id!, _token_hash: (await newInvitationToken()).hash })).error?.code).toBe("TC003");

    expect(await cancelInvitation(managerA.db, managerA.id, businessA, first.id!)).toEqual({ ok: true });
    expect(await cancelInvitation(managerA.db, managerA.id, businessA, first.id!)).toMatchObject({ ok: false });
    expect(await renewInvitation(managerA.db, managerA.id, businessA, first.id!)).toMatchObject({ ok: false });

    // After a cancellation the same person can be invited again; the cancelled link stays dead.
    const second = await invite(ownerA, stranger.email, "field_employee");
    expect(second.error).toBeNull();
    expect((await ownerA.db.rpc("cancel_invitation", { _invitation_id: second.id! })).error).toBeNull();
    expect(await acceptInvitation(stranger.db, second.token)).toEqual({ state: "cancelled" });
    expect(await membershipsOf(stranger.id)).toEqual([]);
  });

  it("invitation email: a failed delivery keeps the invitation and says so; a resend carries a working link", async () => {
    const { ownerA, fieldA, mailed } = users;
    const base = "https://hub.example.com";
    // Stand-in for the email service; every other request goes to the database as usual.
    const outbox: { to: string[]; text: string; html: string }[] = [];
    let answer = () => new Response(JSON.stringify({ message: "down" }), { status: 500 });
    const passThrough = globalThis.fetch;
    vi.stubGlobal("fetch", (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      if (input !== "https://api.resend.com/emails") return passThrough(input, init);
      outbox.push(JSON.parse(String(init?.body)));
      return Promise.resolve(answer());
    });
    vi.stubEnv("RESEND_API_KEY", "test-key-not-real");
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect((await team(ownerA)).emailReady).toBe(true);
      // Someone without the authority to invite sends nothing.
      expect(await createInvitation(fieldA.db, fieldA.id, businessA, { email: mailed.email, role: "field_employee" }, base)).toMatchObject({ ok: false });
      expect(outbox).toHaveLength(0);

      const failed = await createInvitation(ownerA.db, ownerA.id, businessA, { email: mailed.email, role: "field_employee" }, base);
      expect(failed).toMatchObject({ ok: true, emailed: false, reason: "unavailable" });
      if (!failed.ok) throw new Error("unreachable");
      expect(outbox).toHaveLength(1);
      const saved = await admin.from("invitations").select("status, token_hash").eq("id", failed.invitationId).single();
      expect(saved.data?.status).toBe("pending");
      expect((await team(ownerA)).invitations.find((item) => item.id === failed.invitationId)?.status).toBe("pending");

      // Without a confirmed web address for the app no email leaves at all.
      expect(await renewInvitation(ownerA.db, ownerA.id, businessA, failed.invitationId, null)).toMatchObject({ ok: true, emailed: false, reason: "no_link" });
      expect(outbox).toHaveLength(1);

      // The retry: the email service accepts, and the link in the email is the one that works.
      answer = () => new Response(JSON.stringify({ id: "msg_1" }), { status: 200 });
      expect(await renewInvitation(ownerA.db, ownerA.id, businessA, failed.invitationId, base)).toEqual({
        ok: true,
        emailed: true,
        invitationId: failed.invitationId,
      });
      expect(outbox).toHaveLength(2);
      const message = outbox[1]!;
      expect(message.to).toEqual([mailed.email]);
      const token = /https:\/\/hub\.example\.com\/invite\/([A-Za-z0-9_-]+)/.exec(message.text)?.[1] ?? "";
      expect(token).not.toBe("");
      expect(message.html).toContain(`${base}/invite/${token}`);
      expect(message.text).toContain(`Team A ${runId}`);
      expect(message.text).toContain("Field employee");
      expect(message.text).toContain("expires in 7 days");

      // Only the hash is stored, it matches the emailed token, and it appears nowhere in the email.
      const stored = await admin.from("invitations").select("token_hash").eq("id", failed.invitationId).single();
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
      const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
      expect(stored.data?.token_hash).toBe(hash);
      expect(stored.data?.token_hash).not.toBe(saved.data?.token_hash);
      expect(message.text + message.html).not.toContain(hash);

      expect(await previewInvitation(mailed.db, token)).toMatchObject({ state: "valid", email: mailed.email });
      expect(await previewInvitation(users.stranger.db, token)).toMatchObject({ state: "wrong_account" });
      expect(await acceptInvitation(mailed.db, token)).toEqual({ state: "accepted", businessId: businessA });
      expect(await membershipsOf(mailed.id)).toEqual([{ business_id: businessA, role: "field_employee", status: "active" }]);
    } finally {
      quiet.mockRestore();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });

  it("owner invitations and lost authority: office managers cannot manage them, and a deactivated inviter's invitation dies", async () => {
    const { ownerA, managerA, stranger, late } = users;
    const ownerInvite = await invite(ownerA, stranger.email, "owner");
    expect(ownerInvite.error).toBeNull();
    expect(await cancelInvitation(managerA.db, managerA.id, businessA, ownerInvite.id!)).toMatchObject({ ok: false });
    expect(await renewInvitation(managerA.db, managerA.id, businessA, ownerInvite.id!)).toMatchObject({ ok: false });
    expect((await managerA.db.rpc("renew_invitation", { _invitation_id: ownerInvite.id!, _token_hash: (await newInvitationToken()).hash })).error?.code).toBe("42501");
    expect((await team(ownerA)).invitations.find((item) => item.id === ownerInvite.id)?.status).toBe("pending");
    expect(await acceptInvitation(stranger.db, ownerInvite.token)).toEqual({ state: "accepted", businessId: businessA });
    expect(await membershipsOf(stranger.id)).toEqual([{ business_id: businessA, role: "owner", status: "active" }]);

    const byManager = await invite(managerA, late.email, "field_employee");
    expect(byManager.error).toBeNull();
    expect(await updateMember(ownerA.db, ownerA.id, businessA, managerA.id, { status: "inactive" })).toEqual({ ok: true });
    expect(await previewInvitation(late.db, byManager.token)).toMatchObject({ state: "withdrawn" });
    expect(await acceptInvitation(late.db, byManager.token)).toEqual({ state: "withdrawn" });
    expect(await membershipsOf(late.id)).toEqual([]);
    // A deactivated manager can no longer invite or see invitations.
    expect((await invite(managerA, `x-${runId}@example.com`, "field_employee")).error?.code).toBe("42501");
    expect((await managerA.db.from("invitations").select("id")).data).toEqual([]);
  });
});
