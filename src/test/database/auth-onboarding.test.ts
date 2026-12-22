// @vitest-environment node
//
// Live tests for sign-in, onboarding, membership handling and demo-data access.
// They call the same server-side helpers the app's server functions call, with database
// clients built exactly as the server builds them: the publishable key plus the signed-in
// person's bearer token. Test accounts and businesses are created, then removed again.
//
// Needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY in the
// environment; without them the whole suite is skipped.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Database } from "@/integrations/supabase/types";
import type { OnboardingInput } from "@/lib/auth/schemas";
import { decideAccess } from "@/lib/data/access";
import {
  loadAccessContext,
  loadCustomers,
  loadDashboard,
  loadEmployees,
  loadJobs,
  loadWorkspace,
  registerBusinessOnce,
  requireActiveMembership,
} from "@/lib/data/business.server";

const url = process.env["SUPABASE_URL"];
const publishableKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const configured = Boolean(url && publishableKey && serviceKey);

type Db = SupabaseClient<Database>;
type UserName = "newOwner" | "demoOwner" | "employee";
interface TestUser { id: string; email: string; password: string; db: Db }

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const runId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const details = (name: string): OnboardingInput => ({
  name,
  businessType: "Plumbing",
  email: "office@example.com",
  phone: "(555) 010-0100",
  addressLine1: "1 Test Street",
  addressLine2: "",
  city: "Testville",
  state: "IA",
  postalCode: "50001",
});

describe.skipIf(!configured)("sign-in, onboarding and memberships", () => {
  let admin: Db;
  const users = {} as Record<UserName, TestUser>;
  let unconfirmed = { id: "", email: "", password: "" };
  const businessIds: string[] = [];
  const previousDemoId = process.env["DEMO_BUSINESS_ID"];

  /** A client like the one the server builds from a forwarded bearer token. */
  const withToken = (token: string): Db =>
    createClient<Database>(url!, publishableKey!, {
      ...options,
      global: { headers: { Authorization: `Bearer ${token}` } },
    });

  beforeAll(async () => {
    admin = createClient<Database>(url!, serviceKey!, options);
    for (const name of ["newOwner", "demoOwner", "employee"] as const) {
      const email = `hub-auth-${runId}-${name.toLowerCase()}@example.com`;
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
      users[name] = { id: created.data.user.id, email, password, db: withToken(signedIn.data.session.access_token) };
    }
    const email = `hub-auth-${runId}-pending@example.com`;
    const password = `Pw-${runId}-pending!`;
    const pending = await admin.auth.admin.createUser({ email, password, email_confirm: false });
    if (pending.error) throw pending.error;
    unconfirmed = { id: pending.data.user.id, email, password };
  }, 120_000);

  afterAll(async () => {
    if (previousDemoId === undefined) delete process.env["DEMO_BUSINESS_ID"];
    else process.env["DEMO_BUSINESS_ID"] = previousDemoId;
    if (!admin) return;
    if (businessIds.length > 0) {
      expect((await admin.from("businesses").delete().in("id", businessIds)).error).toBeNull();
    }
    for (const id of [...Object.values(users).map((user) => user.id), unconfirmed.id].filter(Boolean)) {
      expect((await admin.auth.admin.deleteUser(id)).error).toBeNull();
    }
  }, 120_000);

  it("sign-in: a wrong password is refused", async () => {
    const attempt = await createClient(url!, publishableKey!, options).auth.signInWithPassword({
      email: users.newOwner.email,
      password: "definitely-not-the-password",
    });
    expect(attempt.data.session).toBeNull();
    expect(attempt.error?.code).toBe("invalid_credentials");
  });

  it("registration: an account whose email is not confirmed cannot sign in", async () => {
    const attempt = await createClient(url!, publishableKey!, options).auth.signInWithPassword({
      email: unconfirmed.email,
      password: unconfirmed.password,
    });
    expect(attempt.data.session).toBeNull();
    expect(attempt.error?.code).toBe("email_not_confirmed");
  });

  it("server identity: the forwarded token decides who the server acts as", async () => {
    const access = await loadAccessContext(users.newOwner.db, users.newOwner.id);
    expect(access.user).toEqual({ id: users.newOwner.id, email: users.newOwner.email, name: "Test newOwner" });

    // No token: nothing is readable and nothing can be registered.
    const anonymous = createClient<Database>(url!, publishableKey!, options);
    await expect(registerBusinessOnce(anonymous, users.newOwner.id, details("Anonymous Co"))).rejects.toThrow();
    // Someone else's token cannot act for this person: they see none of this person's rows.
    const spoofed = await loadAccessContext(users.demoOwner.db, users.newOwner.id);
    expect(spoofed.memberships).toHaveLength(0);
    expect(spoofed.user.email).toBe("");
  });

  it("onboarding: a new account has no membership and is sent to onboarding", async () => {
    const access = await loadAccessContext(users.newOwner.db, users.newOwner.id);
    expect(access.memberships).toHaveLength(0);
    expect(decideAccess(access.memberships, null)).toEqual({ kind: "onboarding" });
  });

  it("onboarding: registers the business with the caller as its active owner", async () => {
    const result = await registerBusinessOnce(users.newOwner.db, users.newOwner.id, details(`Onboarded ${runId}`));
    businessIds.push(result.businessId);
    expect(result.created).toBe(true);

    const membership = await admin.from("memberships").select("role, status, user_id").eq("business_id", result.businessId);
    expect(membership.data).toEqual([{ role: "owner", status: "active", user_id: users.newOwner.id }]);
    const business = await admin
      .from("businesses")
      .select("name, business_type, email, phone, address_line1, address_line2, city, state, postal_code, created_by")
      .eq("id", result.businessId)
      .single();
    expect(business.data).toEqual({
      name: `Onboarded ${runId}`,
      business_type: "Plumbing",
      email: "office@example.com",
      phone: "(555) 010-0100",
      address_line1: "1 Test Street",
      address_line2: null,
      city: "Testville",
      state: "IA",
      postal_code: "50001",
      created_by: users.newOwner.id,
    });
  });

  it("onboarding: a refresh or retry finds the existing membership instead of registering again", async () => {
    const again = await registerBusinessOnce(users.newOwner.db, users.newOwner.id, details(`Onboarded ${runId}`));
    expect(again).toEqual({ businessId: businessIds[0], created: false });
    const owned = await admin.from("businesses").select("id").eq("created_by", users.newOwner.id);
    expect(owned.data).toHaveLength(1);

    const access = await loadAccessContext(users.newOwner.db, users.newOwner.id);
    const decision = decideAccess(access.memberships, null);
    expect(decision.kind).toBe("enter");
    expect(access.memberships[0]?.businessName).toBe(`Onboarded ${runId}`);
  });

  it("onboarding: the browser cannot create a business or grant itself ownership directly", async () => {
    const business = await users.employee.db.from("businesses").insert({ name: "Direct insert" }).select("id");
    expect(business.error).not.toBeNull();
    const membership = await users.employee.db
      .from("memberships")
      .insert({ business_id: businessIds[0]!, user_id: users.employee.id, role: "owner", status: "active" })
      .select("id");
    expect(membership.error).not.toBeNull();
  });

  it("dashboard: a newly registered business is real and empty, never demo data", async () => {
    const { db, id } = users.newOwner;
    const businessId = businessIds[0]!;
    const workspace = await loadWorkspace(db, id, businessId);
    expect(workspace.isDemo).toBe(false);
    expect(workspace.business).toMatchObject({ id: businessId, name: `Onboarded ${runId}`, trade: "Plumbing" });
    expect(workspace.user).toMatchObject({ id, role: "Owner", name: "Test newOwner" });

    expect(await loadJobs(db, id, businessId)).toEqual({ isDemo: false, jobs: [] });
    expect(await loadCustomers(db, id, businessId)).toEqual({ isDemo: false, customers: [] });
    expect(await loadDashboard(db, id, businessId)).toEqual({
      isDemo: false,
      summary: { activeJobs: 0, scheduledJobs: 0, jobsInProgress: 0, completedJobs: 0 },
      recentJobs: [],
      activity: [],
      upcoming: [],
    });
    const team = await loadEmployees(db, id, businessId);
    expect(team.employees).toEqual([
      expect.objectContaining({ name: "Test newOwner", role: "Owner", status: "Active" }),
    ]);
  });

  it("demo data: only active members of the designated demo business receive it", async () => {
    const demo = await registerBusinessOnce(users.demoOwner.db, users.demoOwner.id, details(`Demo ${runId}`));
    businessIds.push(demo.businessId);
    process.env["DEMO_BUSINESS_ID"] = demo.businessId;

    const forMember = await loadDashboard(users.demoOwner.db, users.demoOwner.id, demo.businessId);
    expect(forMember.isDemo).toBe(true);
    expect(forMember.recentJobs.length).toBeGreaterThan(0);
    expect((await loadWorkspace(users.demoOwner.db, users.demoOwner.id, demo.businessId)).business.name).toBe(
      "Ridgeline Home Services",
    );

    // An account that is not a member is refused everything about the demo business.
    const { db, id } = users.newOwner;
    for (const load of [loadWorkspace, loadJobs, loadCustomers, loadEmployees, loadDashboard]) {
      await expect(load(db, id, demo.businessId)).rejects.toThrow(/Forbidden/);
    }
    // And their own business stays free of demo records.
    expect((await loadJobs(db, id, businessIds[0]!)).isDemo).toBe(false);
  });

  it("memberships: several active memberships require an explicit choice", async () => {
    const added = await admin.from("memberships").insert({
      business_id: businessIds[1]!,
      user_id: users.newOwner.id,
      role: "office_manager",
      status: "active",
    });
    expect(added.error).toBeNull();

    const access = await loadAccessContext(users.newOwner.db, users.newOwner.id);
    expect(access.memberships.filter((membership) => membership.status === "active")).toHaveLength(2);
    expect(decideAccess(access.memberships, null).kind).toBe("select");
    const chosen = decideAccess(access.memberships, businessIds[1]!);
    expect(chosen).toMatchObject({ kind: "enter", membership: { businessId: businessIds[1], role: "office_manager" } });
  });

  it("memberships: an inactive membership opens nothing", async () => {
    const deactivated = await admin
      .from("memberships")
      .update({ status: "inactive" })
      .eq("business_id", businessIds[1]!)
      .eq("user_id", users.newOwner.id);
    expect(deactivated.error).toBeNull();

    const { db, id } = users.newOwner;
    await expect(requireActiveMembership(db, id, businessIds[1]!)).rejects.toThrow(/Forbidden/);
    await expect(loadDashboard(db, id, businessIds[1]!)).rejects.toThrow(/Forbidden/);
    const access = await loadAccessContext(db, id);
    // Back to a single active membership; the remembered inactive one is ignored.
    expect(decideAccess(access.memberships, businessIds[1]!)).toMatchObject({
      kind: "enter",
      membership: { businessId: businessIds[0] },
    });

    // Someone whose only membership is inactive is treated as having none.
    const only = await admin.from("memberships").insert({
      business_id: businessIds[0]!,
      user_id: users.employee.id,
      role: "field_employee",
      status: "inactive",
    });
    expect(only.error).toBeNull();
    const employeeAccess = await loadAccessContext(users.employee.db, users.employee.id);
    expect(employeeAccess.memberships).toEqual([
      { businessId: businessIds[0], businessName: null, role: "field_employee", status: "inactive" },
    ]);
    expect(decideAccess(employeeAccess.memberships, businessIds[0]!)).toEqual({ kind: "onboarding" });
    await expect(loadWorkspace(users.employee.db, users.employee.id, businessIds[0]!)).rejects.toThrow(/Forbidden/);
  });
});
