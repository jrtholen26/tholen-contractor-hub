// @vitest-environment node
//
// Live database tests for tenant isolation, roles and integrity rules.
// They run against the connected Supabase project with real sign-ins, so row level
// security is exercised exactly as the app will use it. Two test businesses and six
// test users are created, then removed again afterwards.
//
// Needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY in the
// environment; without them the whole suite is skipped.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env["SUPABASE_URL"];
const publishableKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const configured = Boolean(url && publishableKey && serviceKey);

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const runId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const TENANT_TABLES = [
  "memberships",
  "customers",
  "jobs",
  "job_assignments",
  "job_notes",
  "job_activity",
] as const;

type Result = { data: unknown; error: { code?: string; message: string } | null };
type TestUser = { id: string; client: SupabaseClient };
type UserName = "ownerA" | "managerA" | "fieldA" | "fieldA2" | "ownerB" | "outsider";

const rows = (result: Result): Record<string, unknown>[] => {
  expect(result.error).toBeNull();
  return (result.data ?? []) as Record<string, unknown>[];
};
const one = (result: Result): Record<string, unknown> => {
  const list = rows(result);
  expect(list).toHaveLength(1);
  return list[0]!;
};
const expectDenied = (result: Result, code?: string) => {
  expect(result.error).not.toBeNull();
  if (code) expect(result.error?.code).toBe(code);
};

describe.skipIf(!configured)("database: tenant isolation and roles", () => {
  let admin: SupabaseClient;
  let anon: SupabaseClient;
  const users = {} as Record<UserName, TestUser>;
  const ids = {
    businessA: "",
    businessB: "",
    customerA: "",
    customerA2: "",
    customerB: "",
    jobA: "",
    jobA2: "",
    jobB: "",
    managerNote: "",
  };

  beforeAll(async () => {
    admin = createClient(url!, serviceKey!, options);
    anon = createClient(url!, publishableKey!, options);
    const names: UserName[] = ["ownerA", "managerA", "fieldA", "fieldA2", "ownerB", "outsider"];
    for (const name of names) {
      const email = `hub-test-${runId}-${name.toLowerCase()}@example.com`;
      const password = `Pw-${runId}-${Math.random().toString(36).slice(2)}!`;
      const created = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: `Test ${name}` },
      });
      if (created.error) throw created.error;
      const client = createClient(url!, publishableKey!, options);
      const signedIn = await client.auth.signInWithPassword({ email, password });
      if (signedIn.error) throw signedIn.error;
      users[name] = { id: created.data.user.id, client };
    }
  }, 120_000);

  afterAll(async () => {
    if (!admin) return;
    const businessIds = [ids.businessA, ids.businessB].filter(Boolean);
    if (businessIds.length > 0) {
      const removed = await admin.from("businesses").delete().in("id", businessIds);
      expect(removed.error).toBeNull();
    }
    for (const user of Object.values(users)) {
      const removed = await admin.auth.admin.deleteUser(user.id);
      expect(removed.error).toBeNull();
    }
  }, 120_000);

  it("creates a profile for every new account", async () => {
    const profiles = rows(
      await admin
        .from("profiles")
        .select("id, full_name")
        .in(
          "id",
          Object.values(users).map((user) => user.id),
        ),
    );
    expect(profiles).toHaveLength(6);
    expect(profiles.every((profile) => String(profile["full_name"]).startsWith("Test "))).toBe(true);
  });

  it("onboarding: registers a business with the caller as its active owner", async () => {
    expectDenied(await anon.rpc("register_business", { _name: "Anonymous Co" }));
    expectDenied(await users.ownerA.client.rpc("register_business", { _name: "   " }));

    const a = await users.ownerA.client.rpc("register_business", { _name: `Test A ${runId}` });
    expect(a.error).toBeNull();
    ids.businessA = a.data as string;
    const b = await users.ownerB.client.rpc("register_business", { _name: `Test B ${runId}` });
    expect(b.error).toBeNull();
    ids.businessB = b.data as string;
    expect(ids.businessA).not.toBe(ids.businessB);

    const membership = one(
      await users.ownerA.client.from("memberships").select("*").eq("business_id", ids.businessA),
    );
    expect(membership).toMatchObject({ user_id: users.ownerA.id, role: "owner", status: "active" });
  });

  it("onboarding: nobody can join an existing business or create one directly", async () => {
    for (const role of ["owner", "office_manager", "field_employee"]) {
      expectDenied(
        await users.outsider.client
          .from("memberships")
          .insert({ business_id: ids.businessA, user_id: users.outsider.id, role, status: "active" }),
      );
    }
    expectDenied(await users.outsider.client.from("businesses").insert({ name: "Direct insert" }));
    const memberships = rows(
      await admin.from("memberships").select("id").eq("user_id", users.outsider.id),
    );
    expect(memberships).toHaveLength(0);
  });

  it("memberships: nobody is added directly; people join only through an invitation", async () => {
    const add = (by: TestUser, userId: string, role: string) =>
      by.client
        .from("memberships")
        .insert({ business_id: ids.businessA, user_id: userId, role, status: "active" })
        .select();
    expectDenied(await add(users.ownerA, users.managerA.id, "office_manager"));
    expectDenied(await add(users.fieldA, users.outsider.id, "field_employee"));
    // The team for the rest of this suite is set up the way an accepted invitation would.
    const team = await admin.from("memberships").insert([
      { business_id: ids.businessA, user_id: users.managerA.id, role: "office_manager", status: "active" },
      { business_id: ids.businessA, user_id: users.fieldA.id, role: "field_employee", status: "active" },
      { business_id: ids.businessA, user_id: users.fieldA2.id, role: "field_employee", status: "active" },
    ]);
    expect(team.error).toBeNull();
    expectDenied(await add(users.managerA, users.outsider.id, "field_employee"));
  });

  it("memberships: office managers can never grant or touch the owner role", async () => {
    const manager = users.managerA.client;
    expectDenied(
      await manager.from("memberships").insert({
        business_id: ids.businessA,
        user_id: users.outsider.id,
        role: "owner",
        status: "active",
      }),
    );
    expectDenied(
      await manager
        .from("memberships")
        .update({ role: "owner" })
        .eq("business_id", ids.businessA)
        .eq("user_id", users.fieldA.id)
        .select(),
    );
    expectDenied(
      await manager
        .from("memberships")
        .update({ role: "owner" })
        .eq("business_id", ids.businessA)
        .eq("user_id", users.managerA.id)
        .select(),
    );
    // The owner's own membership is out of an office manager's reach.
    expect(
      rows(
        await manager
          .from("memberships")
          .update({ role: "field_employee" })
          .eq("business_id", ids.businessA)
          .eq("user_id", users.ownerA.id)
          .select(),
      ),
    ).toHaveLength(0);
    expect(
      rows(
        await manager
          .from("memberships")
          .delete()
          .eq("business_id", ids.businessA)
          .eq("user_id", users.ownerA.id)
          .select(),
      ),
    ).toHaveLength(0);
    // Field employees cannot change anyone, themselves included.
    expect(
      rows(
        await users.fieldA.client
          .from("memberships")
          .update({ role: "office_manager" })
          .eq("user_id", users.fieldA.id)
          .select(),
      ),
    ).toHaveLength(0);
  });

  it("memberships: a business always keeps an active owner", async () => {
    const own = () =>
      users.ownerA.client
        .from("memberships")
        .update({ role: "office_manager" })
        .eq("business_id", ids.businessA)
        .eq("user_id", users.ownerA.id)
        .select();
    expectDenied(await own(), "23514");
    expectDenied(
      await users.ownerA.client
        .from("memberships")
        .delete()
        .eq("business_id", ids.businessA)
        .eq("user_id", users.ownerA.id)
        .select(),
      "23514",
    );
  });

  it("memberships and profiles: visibility follows the role", async () => {
    const inA = (user: TestUser) =>
      user.client.from("memberships").select("user_id").eq("business_id", ids.businessA);
    expect(rows(await inA(users.ownerA))).toHaveLength(4);
    expect(rows(await inA(users.managerA))).toHaveLength(4);
    const fieldView = rows(await inA(users.fieldA));
    expect(fieldView.map((row) => row["user_id"])).toEqual([users.fieldA.id]);

    expect(rows(await users.managerA.client.from("profiles").select("id"))).toHaveLength(4);
    expect(rows(await users.fieldA.client.from("profiles").select("id"))).toHaveLength(1);
    expect(rows(await users.ownerB.client.from("profiles").select("id"))).toHaveLength(1);

    // Own name is editable; the email column and other people's profiles are not.
    one(
      await users.fieldA.client
        .from("profiles")
        .update({ full_name: "Field A" })
        .eq("id", users.fieldA.id)
        .select(),
    );
    expectDenied(
      await users.fieldA.client
        .from("profiles")
        .update({ email: "x@example.com" })
        .eq("id", users.fieldA.id),
    );
    expect(
      rows(
        await users.managerA.client
          .from("profiles")
          .update({ full_name: "Hijacked" })
          .eq("id", users.fieldA.id)
          .select(),
      ),
    ).toHaveLength(0);
  });

  it("customers: managed by owners and office managers only", async () => {
    const customer = (name: string, businessId: string) => ({ business_id: businessId, name });
    ids.customerA = one(
      await users.managerA.client
        .from("customers")
        .insert({ ...customer("Customer A1", ids.businessA), customer_type: "commercial" })
        .select(),
    )["id"] as string;
    ids.customerA2 = one(
      await users.ownerA.client
        .from("customers")
        .insert(customer("Customer A2", ids.businessA))
        .select(),
    )["id"] as string;
    ids.customerB = one(
      await users.ownerB.client
        .from("customers")
        .insert(customer("Customer B1", ids.businessB))
        .select(),
    )["id"] as string;

    expectDenied(
      await users.fieldA.client.from("customers").insert(customer("Nope", ids.businessA)),
    );
    expectDenied(
      await users.ownerA.client
        .from("customers")
        .insert({ ...customer("Bad type", ids.businessA), customer_type: "industrial" }),
    );
    expectDenied(await users.ownerA.client.from("customers").insert(customer("  ", ids.businessA)));
  });

  it("jobs: numbers are per business, sequential and safe under concurrency", async () => {
    const job = (title: string) => ({
      business_id: ids.businessA,
      customer_id: ids.customerA,
      title,
    });
    const first = one(await users.managerA.client.from("jobs").insert(job("Job A1")).select());
    ids.jobA = first["id"] as string;
    expect(first["job_number"]).toBe(1);
    expect(first["created_by"]).toBe(users.managerA.id);

    const firstB = one(
      await users.ownerB.client
        .from("jobs")
        .insert({ business_id: ids.businessB, customer_id: ids.customerB, title: "Job B1" })
        .select(),
    );
    ids.jobB = firstB["id"] as string;
    expect(firstB["job_number"]).toBe(1);

    // A number supplied by the caller is ignored.
    const second = one(
      await users.ownerA.client
        .from("jobs")
        .insert({ ...job("Job A2"), job_number: 999 })
        .select(),
    );
    ids.jobA2 = second["id"] as string;
    expect(second["job_number"]).toBe(2);

    const parallel = await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        (index % 2 === 0 ? users.ownerA : users.managerA).client
          .from("jobs")
          .insert(job(`Concurrent ${index}`))
          .select(),
      ),
    );
    const numbers = parallel.map((result) => one(result)["job_number"] as number);
    expect([...numbers].sort((x, y) => x - y)).toEqual(
      Array.from({ length: 20 }, (_, index) => index + 3),
    );

    // Even privileged access cannot renumber a job or create a duplicate number.
    expectDenied(await admin.from("jobs").update({ job_number: 1 }).eq("id", ids.jobA2));
  });

  it("integrity: related records must belong to the same business", async () => {
    // A job cannot use another business's customer, even with privileged access.
    expectDenied(
      await admin
        .from("jobs")
        .insert({ business_id: ids.businessA, customer_id: ids.customerB, title: "Cross" }),
      "23503",
    );
    expectDenied(
      await users.ownerA.client
        .from("jobs")
        .insert({ business_id: ids.businessA, customer_id: ids.customerB, title: "Cross" }),
    );
    // Someone outside the business cannot be assigned to its job.
    expectDenied(
      await admin
        .from("job_assignments")
        .insert({ business_id: ids.businessA, job_id: ids.jobA, user_id: users.ownerB.id }),
      "23503",
    );
    // A note cannot attach to a job of another business.
    expectDenied(
      await admin
        .from("job_notes")
        .insert({ business_id: ids.businessB, job_id: ids.jobA, body: "Cross" }),
      "23503",
    );
    // Records cannot be moved between businesses.
    expectDenied(
      await admin.from("customers").update({ business_id: ids.businessB }).eq("id", ids.customerA2),
    );
    // A customer with jobs cannot be deleted; one without jobs can.
    expectDenied(
      await users.ownerA.client.from("customers").delete().eq("id", ids.customerA),
      "23503",
    );
    one(await users.ownerA.client.from("customers").delete().eq("id", ids.customerA2).select());
  });

  it("assignments: made by managers, unique per job and person", async () => {
    const assign = (by: TestUser, jobId: string, userId: string) =>
      by.client
        .from("job_assignments")
        .insert({ business_id: ids.businessA, job_id: jobId, user_id: userId })
        .select();
    one(await assign(users.managerA, ids.jobA, users.fieldA.id));
    expectDenied(await assign(users.managerA, ids.jobA, users.fieldA.id), "23505");
    expectDenied(await assign(users.fieldA, ids.jobA2, users.fieldA.id));
    expectDenied(await assign(users.fieldA2, ids.jobA, users.fieldA2.id));
  });

  it("field employees: see only assigned jobs and that job's customer", async () => {
    const field = users.fieldA.client;
    const jobs = rows(await field.from("jobs").select("id"));
    expect(jobs.map((row) => row["id"])).toEqual([ids.jobA]);
    expect(rows(await users.fieldA2.client.from("jobs").select("id"))).toHaveLength(0);
    expect(rows(await users.managerA.client.from("jobs").select("id"))).toHaveLength(22);

    const customers = rows(await field.from("customers").select("id"));
    expect(customers.map((row) => row["id"])).toEqual([ids.customerA]);
    expect(rows(await users.fieldA2.client.from("customers").select("id"))).toHaveLength(0);
    expect(
      rows(
        await field.from("customers").update({ name: "Changed" }).eq("id", ids.customerA).select(),
      ),
    ).toHaveLength(0);
    expect(
      rows(await field.from("customers").delete().eq("id", ids.customerA).select()),
    ).toHaveLength(0);

    expect(
      rows(await field.from("job_assignments").select("user_id")).map((row) => row["user_id"]),
    ).toEqual([users.fieldA.id]);
  });

  it("field employees: may only move an assigned job through its progress statuses", async () => {
    const field = users.fieldA.client;
    const update = (client: SupabaseClient, jobId: string, patch: Record<string, unknown>) =>
      client.from("jobs").update(patch).eq("id", jobId).select();

    // Not yet scheduled: a field employee cannot start it.
    expectDenied(await update(field, ids.jobA, { status: "in_progress" }), "42501");
    one(await update(users.managerA.client, ids.jobA, { status: "scheduled", priority: "high" }));

    expectDenied(await update(field, ids.jobA, { title: "Renamed" }), "42501");
    expectDenied(await update(field, ids.jobA, { priority: "low" }), "42501");
    expectDenied(await update(field, ids.jobA, { status: "cancelled" }), "42501");
    expectDenied(await update(field, ids.jobA, { status: "new" }), "42501");

    expect(one(await update(field, ids.jobA, { status: "in_progress" }))["completed_at"]).toBeNull();
    const done = one(await update(field, ids.jobA, { status: "completed" }));
    expect(done["completed_at"]).not.toBeNull();
    // Reopening a completed job is a manager's call.
    expectDenied(await update(field, ids.jobA, { status: "in_progress" }), "42501");
    expect(
      one(await update(users.managerA.client, ids.jobA, { status: "in_progress" }))["completed_at"],
    ).toBeNull();

    // Unassigned jobs are invisible, so nothing is updated or deleted.
    expect(rows(await update(field, ids.jobA2, { status: "in_progress" }))).toHaveLength(0);
    expect(rows(await field.from("jobs").delete().eq("id", ids.jobA).select())).toHaveLength(0);
    expectDenied(
      await field
        .from("jobs")
        .insert({ business_id: ids.businessA, customer_id: ids.customerA, title: "Nope" }),
    );
  });

  it("notes: added by managers and assigned field employees, as themselves", async () => {
    const note = (authorId: string, jobId: string, body: string) => ({
      business_id: ids.businessA,
      job_id: jobId,
      author_id: authorId,
      body,
    });
    const fieldNote = one(
      await users.fieldA.client
        .from("job_notes")
        .insert(note(users.fieldA.id, ids.jobA, "On site"))
        .select(),
    );
    ids.managerNote = one(
      await users.managerA.client
        .from("job_notes")
        .insert(note(users.managerA.id, ids.jobA, "Call first"))
        .select(),
    )["id"] as string;

    // Not assigned, not their job, or posing as someone else.
    expectDenied(
      await users.fieldA2.client.from("job_notes").insert(note(users.fieldA2.id, ids.jobA, "x")),
    );
    expectDenied(
      await users.fieldA.client.from("job_notes").insert(note(users.fieldA.id, ids.jobA2, "x")),
    );
    expectDenied(
      await users.fieldA.client.from("job_notes").insert(note(users.managerA.id, ids.jobA, "x")),
    );

    expect(rows(await users.fieldA.client.from("job_notes").select("id"))).toHaveLength(2);
    expect(rows(await users.fieldA2.client.from("job_notes").select("id"))).toHaveLength(0);
    // Only the author edits a note, and only its text.
    one(
      await users.fieldA.client
        .from("job_notes")
        .update({ body: "On site, started" })
        .eq("id", fieldNote["id"])
        .select(),
    );
    expect(
      rows(
        await users.fieldA.client
          .from("job_notes")
          .update({ body: "Edited" })
          .eq("id", ids.managerNote)
          .select(),
      ),
    ).toHaveLength(0);
    expectDenied(
      await users.fieldA.client
        .from("job_notes")
        .update({ author_id: users.managerA.id })
        .eq("id", fieldNote["id"]),
    );
  });

  it("activity: recorded automatically and read-only", async () => {
    const events = rows(
      await users.managerA.client.from("job_activity").select("event_type").eq("job_id", ids.jobA),
    ).map((row) => row["event_type"]);
    for (const expected of ["job_created", "status_changed", "assignment_added", "note_added"]) {
      expect(events).toContain(expected);
    }
    expect(
      rows(await users.fieldA.client.from("job_activity").select("job_id")).every(
        (row) => row["job_id"] === ids.jobA,
      ),
    ).toBe(true);
    expectDenied(
      await users.ownerA.client.from("job_activity").insert({
        business_id: ids.businessA,
        job_id: ids.jobA,
        event_type: "note_added",
      }),
    );
    expectDenied(
      await users.ownerA.client.from("job_activity").delete().eq("job_id", ids.jobA).select(),
    );
  });

  it("business settings: owners and office managers only, and no one deletes a business", async () => {
    const rename = (user: TestUser) =>
      user.client.from("businesses").update({ phone: "555-0100" }).eq("id", ids.businessA).select();
    one(await rename(users.managerA));
    expect(rows(await rename(users.fieldA))).toHaveLength(0);
    expect(rows(await rename(users.ownerB))).toHaveLength(0);
    one(await rename(users.ownerA));
    expectDenied(
      await users.managerA.client
        .from("businesses")
        .update({ next_job_number: 1 })
        .eq("id", ids.businessA),
    );
    expectDenied(
      await users.ownerA.client
        .from("businesses")
        .update({ next_job_number: 1 })
        .eq("id", ids.businessA),
    );
    expectDenied(await users.ownerA.client.from("businesses").delete().eq("id", ids.businessA));
  });

  it("cross-business: another business's owner can read nothing", async () => {
    const intruder = users.ownerB.client;
    expect(rows(await intruder.from("businesses").select("id")).map((row) => row["id"])).toEqual([
      ids.businessB,
    ]);
    for (const table of TENANT_TABLES) {
      const leaked = rows(await intruder.from(table).select("*").eq("business_id", ids.businessA));
      expect(leaked, `${table} leaked rows`).toHaveLength(0);
      const all = rows(await intruder.from(table).select("business_id"));
      expect(
        all.every((row) => row["business_id"] === ids.businessB),
        `${table} returned foreign rows`,
      ).toBe(true);
    }
    expect(
      rows(await intruder.from("profiles").select("id").eq("id", users.ownerA.id)),
    ).toHaveLength(0);
    // The reverse direction holds too.
    for (const table of TENANT_TABLES) {
      expect(
        rows(await users.ownerA.client.from(table).select("*").eq("business_id", ids.businessB)),
      ).toHaveLength(0);
    }
  });

  it("cross-business: another business's owner can change nothing", async () => {
    const intruder = users.ownerB.client;
    const inA = { business_id: ids.businessA };
    expectDenied(await intruder.from("customers").insert({ ...inA, name: "Intruder" }));
    expectDenied(
      await intruder.from("jobs").insert({ ...inA, customer_id: ids.customerA, title: "Intruder" }),
    );
    expectDenied(
      await intruder
        .from("job_assignments")
        .insert({ ...inA, job_id: ids.jobA, user_id: users.fieldA.id }),
    );
    expectDenied(
      await intruder
        .from("job_notes")
        .insert({ ...inA, job_id: ids.jobA, author_id: users.ownerB.id, body: "Intruder" }),
    );
    expectDenied(
      await intruder
        .from("memberships")
        .insert({ ...inA, user_id: users.ownerB.id, role: "owner", status: "active" }),
    );

    const changes: Result[] = [
      await intruder.from("businesses").update({ name: "Taken over" }).eq("id", ids.businessA).select(),
      await intruder.from("customers").update({ name: "Taken over" }).eq("id", ids.customerA).select(),
      await intruder.from("jobs").update({ title: "Taken over" }).eq("id", ids.jobA).select(),
      await intruder.from("job_notes").update({ body: "Taken over" }).eq("id", ids.managerNote).select(),
      await intruder
        .from("memberships")
        .update({ role: "field_employee" })
        .eq("business_id", ids.businessA)
        .select(),
      await intruder.from("jobs").delete().eq("id", ids.jobA).select(),
      await intruder.from("job_notes").delete().eq("id", ids.managerNote).select(),
      await intruder.from("job_assignments").delete().eq("job_id", ids.jobA).select(),
      await intruder.from("memberships").delete().eq("business_id", ids.businessA).select(),
    ];
    for (const change of changes) expect(rows(change)).toHaveLength(0);

    // Moving their own record into the other business is refused as well.
    expectDenied(await intruder.from("jobs").update(inA).eq("id", ids.jobB));
    expectDenied(await intruder.from("customers").update(inA).eq("id", ids.customerB));

    // Nothing in business A changed.
    expect(one(await admin.from("jobs").select("title").eq("id", ids.jobA))["title"]).toBe("Job A1");
    expect(
      one(await admin.from("customers").select("name").eq("id", ids.customerA))["name"],
    ).toBe("Customer A1");
    expect(
      rows(await admin.from("memberships").select("id").eq("business_id", ids.businessA)),
    ).toHaveLength(4);
  });

  it("unauthorized: signed-out visitors and non-members get nothing", async () => {
    for (const table of ["profiles", "businesses", ...TENANT_TABLES]) {
      const signedOut = await anon.from(table).select("*").limit(1);
      expect(signedOut.error, `${table} readable while signed out`).not.toBeNull();
      expect(
        rows(await users.outsider.client.from(table).select("*").neq("id", users.outsider.id)),
        `${table} readable by a non-member`,
      ).toHaveLength(0);
    }
    expectDenied(await anon.from("customers").insert({ business_id: ids.businessA, name: "Anon" }));
    for (const fn of ["is_business_owner", "is_business_manager", "current_business_role"]) {
      expectDenied(await users.ownerA.client.rpc(fn, { _business_id: ids.businessA }));
    }
  });

  it("deactivated members lose access immediately", async () => {
    one(
      await users.managerA.client
        .from("job_assignments")
        .insert({ business_id: ids.businessA, job_id: ids.jobA2, user_id: users.fieldA2.id })
        .select(),
    );
    expect(rows(await users.fieldA2.client.from("jobs").select("id"))).toHaveLength(1);
    one(
      await users.managerA.client
        .from("memberships")
        .update({ status: "inactive" })
        .eq("business_id", ids.businessA)
        .eq("user_id", users.fieldA2.id)
        .select(),
    );
    for (const table of ["businesses", "customers", "jobs", "job_assignments", "job_notes"]) {
      expect(rows(await users.fieldA2.client.from(table).select("id"))).toHaveLength(0);
    }
  });

  it("deleting a job removes its assignments, notes and history", async () => {
    one(await users.managerA.client.from("jobs").delete().eq("id", ids.jobA).select());
    for (const table of ["job_assignments", "job_notes", "job_activity"]) {
      expect(rows(await admin.from(table).select("id").eq("job_id", ids.jobA))).toHaveLength(0);
    }
  });
});
