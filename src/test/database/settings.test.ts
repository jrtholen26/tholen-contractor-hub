// @vitest-environment node
//
// Live tests for business and account settings. They call the same server-side helpers the
// app's server functions call, with database clients built as the server builds them
// (publishable key plus the signed-in person's token), so row level security applies. Two
// temporary businesses and four accounts are created, then removed again.
//
// Needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY in the
// environment; without them the whole suite is skipped.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Database } from "@/integrations/supabase/types";
import { loadAccessContext, loadWorkspace, registerBusinessOnce } from "@/lib/data/business.server";
import { loadSettings, saveAccount, saveBusinessProfile } from "@/lib/data/settings.server";

const url = process.env["SUPABASE_URL"];
const publishableKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const configured = Boolean(url && publishableKey && serviceKey);

type Db = SupabaseClient<Database>;
type UserName = "ownerA" | "managerA" | "fieldA" | "ownerB";
interface TestUser { id: string; email: string; password: string; db: Db }

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const runId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const onboarding = (name: string) => ({
  name,
  businessType: "Plumbing" as const,
  email: "first@harbor.example",
  phone: "555-010-0100",
  addressLine1: "1 First Street",
  addressLine2: "",
  city: "Hudson",
  state: "IA",
  postalCode: "50643",
});
const profile = {
  name: `Settings A ${runId}`,
  phone: "(555) 010-0142",
  email: "office@harbor.example",
  addressLine1: "12 Mill Road",
  addressLine2: "Unit 4",
  city: "Cedar Falls",
  state: "IA",
  postalCode: "50613",
};

describe.skipIf(!configured)("business and account settings", () => {
  let admin: Db;
  const users = {} as Record<UserName, TestUser>;
  let businessA = "";
  let businessB = "";

  const signIn = async (email: string, password: string) => {
    const signedIn = await createClient(url!, publishableKey!, options).auth.signInWithPassword({ email, password });
    if (signedIn.error) throw signedIn.error;
    return createClient<Database>(url!, publishableKey!, {
      ...options,
      global: { headers: { Authorization: `Bearer ${signedIn.data.session.access_token}` } },
    });
  };
  const businessRow = async (id: string) => {
    const { data, error } = await admin.from("businesses").select("*").eq("id", id).single();
    if (error) throw error;
    return data;
  };

  beforeAll(async () => {
    admin = createClient<Database>(url!, serviceKey!, options);
    for (const name of ["ownerA", "managerA", "fieldA", "ownerB"] as const) {
      const email = `hub-set-${runId}-${name.toLowerCase()}@example.com`;
      const password = `Pw-${runId}-${Math.random().toString(36).slice(2)}!`;
      const created = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: `Test ${name}` },
      });
      if (created.error) throw created.error;
      users[name] = { id: created.data.user.id, email, password, db: await signIn(email, password) };
    }
    businessA = (await registerBusinessOnce(users.ownerA.db, users.ownerA.id, onboarding(`Settings A ${runId}`))).businessId;
    businessB = (await registerBusinessOnce(users.ownerB.db, users.ownerB.id, onboarding(`Settings B ${runId}`))).businessId;
    const team = await admin.from("memberships").insert([
      { business_id: businessA, user_id: users.managerA.id, role: "office_manager", status: "active" },
      { business_id: businessA, user_id: users.fieldA.id, role: "field_employee", status: "active" },
    ]);
    if (team.error) throw team.error;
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

  it("loads what is already saved, and says who may edit the business", async () => {
    const owner = await loadSettings(users.ownerA.db, users.ownerA.id, businessA);
    expect(owner.business).toMatchObject({
      id: businessA,
      name: `Settings A ${runId}`,
      businessType: "Plumbing",
      email: "first@harbor.example",
      phone: "555-010-0100",
      addressLine1: "1 First Street",
      city: "Hudson",
      state: "IA",
      postalCode: "50643",
    });
    expect(owner.account).toMatchObject({
      id: users.ownerA.id,
      email: users.ownerA.email,
      firstName: "",
      lastName: "",
      displayName: "Test ownerA",
      role: "owner",
    });
    expect(owner.canEditBusiness).toBe(true);
    expect((await loadSettings(users.managerA.db, users.managerA.id, businessA)).canEditBusiness).toBe(true);
    const field = await loadSettings(users.fieldA.db, users.fieldA.id, businessA);
    expect(field.canEditBusiness).toBe(false);
    expect(field.business.name).toBe(`Settings A ${runId}`);
  });

  it("owner edits the business profile; untouched fields keep their values", async () => {
    const before = await businessRow(businessA);
    expect(await saveBusinessProfile(users.ownerA.db, users.ownerA.id, businessA, profile)).toEqual({ ok: true });
    const after = await businessRow(businessA);
    expect(after).toMatchObject({
      name: profile.name,
      phone: "(555) 010-0142",
      email: "office@harbor.example",
      address_line1: "12 Mill Road",
      address_line2: "Unit 4",
      city: "Cedar Falls",
      state: "IA",
      postal_code: "50613",
      business_type: before.business_type,
      next_job_number: before.next_job_number,
      created_by: before.created_by,
      created_at: before.created_at,
    });
  });

  it("office manager edits the business profile, and blank fields are cleared", async () => {
    const result = await saveBusinessProfile(users.managerA.db, users.managerA.id, businessA, {
      ...profile,
      name: `Settings A2 ${runId}`,
      addressLine2: "",
    });
    expect(result).toEqual({ ok: true });
    const row = await businessRow(businessA);
    expect(row.name).toBe(`Settings A2 ${runId}`);
    expect(row.address_line2).toBeNull();
    // The new name is what every member now sees.
    expect((await loadWorkspace(users.fieldA.db, users.fieldA.id, businessA)).business.name).toBe(`Settings A2 ${runId}`);
  });

  it("field employee cannot edit the business profile, through the app or straight at the database", async () => {
    const before = await businessRow(businessA);
    const result = await saveBusinessProfile(users.fieldA.db, users.fieldA.id, businessA, { ...profile, name: "Field takeover" });
    expect(result.ok).toBe(false);
    const direct = await users.fieldA.db.from("businesses").update({ name: "Field takeover" }).eq("id", businessA).select("id");
    expect(direct.error).toBeNull();
    expect(direct.data).toHaveLength(0);
    expect(await businessRow(businessA)).toEqual(before);
  });

  it("one business's changes never reach another, and outsiders cannot edit or read it", async () => {
    const beforeB = await businessRow(businessB);
    await saveBusinessProfile(users.ownerA.db, users.ownerA.id, businessA, profile);
    expect(await businessRow(businessB)).toEqual(beforeB);

    const beforeA = await businessRow(businessA);
    await expect(saveBusinessProfile(users.ownerB.db, users.ownerB.id, businessA, { ...profile, name: "Taken over" })).rejects.toThrow(/Forbidden/);
    await expect(loadSettings(users.ownerB.db, users.ownerB.id, businessA)).rejects.toThrow(/Forbidden/);
    const direct = await users.ownerB.db.from("businesses").update({ name: "Taken over" }).eq("id", businessA).select("id");
    expect(direct.data ?? []).toHaveLength(0);
    expect(await businessRow(businessA)).toEqual(beforeA);
  });

  it("a deactivated office manager loses the ability to edit", async () => {
    const off = await admin.from("memberships").update({ status: "inactive" }).eq("business_id", businessA).eq("user_id", users.managerA.id);
    expect(off.error).toBeNull();
    await expect(saveBusinessProfile(users.managerA.db, users.managerA.id, businessA, { ...profile, name: "Still here" })).rejects.toThrow(/Forbidden/);
    const direct = await users.managerA.db.from("businesses").update({ name: "Still here" }).eq("id", businessA).select("id");
    expect(direct.data ?? []).toHaveLength(0);
    const on = await admin.from("memberships").update({ status: "active" }).eq("business_id", businessA).eq("user_id", users.managerA.id);
    expect(on.error).toBeNull();
  });

  it("every role edits their own details, and the sign-in email stays as it was", async () => {
    for (const name of ["ownerA", "managerA", "fieldA"] as const) {
      const user = users[name];
      const result = await saveAccount(user.db, user.id, {
        firstName: "Dana",
        lastName: name,
        displayName: name === "fieldA" ? "Dee" : "",
        phone: "555-010-0199",
      });
      expect(result, name).toEqual({ ok: true });
      const { account } = await loadSettings(user.db, user.id, businessA);
      expect(account, name).toMatchObject({
        firstName: "Dana",
        lastName: name,
        displayName: name === "fieldA" ? "Dee" : `Dana ${name}`,
        phone: "555-010-0199",
        email: user.email,
      });
    }
    // The display name is what the rest of the app shows.
    expect((await loadAccessContext(users.fieldA.db, users.fieldA.id)).user.name).toBe("Dee");
    const rows = await admin.from("profiles").select("id").in("id", Object.values(users).map((user) => user.id));
    expect(rows.data).toHaveLength(4);
  });

  it("nobody edits another person's details, not even their owner", async () => {
    const before = await admin.from("profiles").select("*").eq("id", users.fieldA.id).single();
    for (const name of ["ownerA", "managerA", "ownerB"] as const) {
      const attempt = await users[name].db
        .from("profiles")
        .update({ first_name: "Hijacked", last_name: "Hijacked", full_name: "Hijacked", phone: "000" })
        .eq("id", users.fieldA.id)
        .select("id");
      expect(attempt.data ?? [], name).toHaveLength(0);
    }
    const email = await users.fieldA.db.from("profiles").update({ email: "other@example.com" }).eq("id", users.fieldA.id);
    expect(email.error?.code).toBe("42501");
    const after = await admin.from("profiles").select("*").eq("id", users.fieldA.id).single();
    expect(after.data).toEqual(before.data);
  });

  it("changes are still there after signing out and in again", async () => {
    const fresh = await signIn(users.ownerA.email, users.ownerA.password);
    const settings = await loadSettings(fresh, users.ownerA.id, businessA);
    expect(settings.business).toMatchObject({ name: profile.name, city: "Cedar Falls", addressLine2: "Unit 4" });
    expect(settings.account).toMatchObject({ firstName: "Dana", lastName: "ownerA", displayName: "Dana ownerA" });
  });

  it("a password can only be changed with a valid session, and the new one then signs in", async () => {
    const { email, password } = users.managerA;
    const next = `New-${runId}-pass!`;
    const anonymous = createClient(url!, publishableKey!, options);
    expect((await anonymous.auth.updateUser({ password: next })).error).not.toBeNull();
    expect((await anonymous.auth.signInWithPassword({ email, password: "not-the-password" })).error?.code).toBe("invalid_credentials");

    const session = createClient(url!, publishableKey!, options);
    expect((await session.auth.signInWithPassword({ email, password })).error).toBeNull();
    expect((await session.auth.updateUser({ password: next })).error).toBeNull();

    const fresh = createClient(url!, publishableKey!, options);
    expect((await fresh.auth.signInWithPassword({ email, password })).error?.code).toBe("invalid_credentials");
    expect((await fresh.auth.signInWithPassword({ email, password: next })).error).toBeNull();
  });
});
