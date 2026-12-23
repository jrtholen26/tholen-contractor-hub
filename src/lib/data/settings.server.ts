// Server-only settings access. Like business.server.ts, every function uses the signed-in
// person's own database client, so row level security has the final say: a business can be
// changed only by its owners and office managers, and a profile only by the person it
// belongs to.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";

import { isDemoBusiness, requireActiveMembership } from "./business.server";
import {
  canEditBusinessProfile,
  displayNameFor,
  type AccountInput,
  type BusinessProfileInput,
  type SettingsData,
  type SettingsWriteResult,
} from "./settings";

type Db = SupabaseClient<Database>;

const blank = (value: string) => (value === "" ? null : value);

export async function loadSettings(db: Db, userId: string, businessId: string): Promise<SettingsData> {
  const role = await requireActiveMembership(db, userId, businessId);
  const [business, profile] = await Promise.all([
    db
      .from("businesses")
      .select("id, name, business_type, phone, email, address_line1, address_line2, city, state, postal_code")
      .eq("id", businessId)
      .maybeSingle(),
    db.from("profiles").select("id, email, first_name, last_name, full_name, phone").eq("id", userId).maybeSingle(),
  ]);
  if (business.error || profile.error) {
    console.error(`[data] settings: ${(business.error ?? profile.error)?.message}`);
    throw new Error("Could not load settings.");
  }
  if (!business.data || !profile.data) throw new Error("Forbidden: no active membership for this business.");

  const isDemo = isDemoBusiness(businessId);
  const row = business.data;
  const me = profile.data;
  return {
    business: {
      id: row.id,
      name: row.name,
      businessType: row.business_type ?? "",
      phone: row.phone ?? "",
      email: row.email ?? "",
      addressLine1: row.address_line1 ?? "",
      addressLine2: row.address_line2 ?? "",
      city: row.city ?? "",
      state: row.state ?? "",
      postalCode: row.postal_code ?? "",
    },
    account: {
      id: me.id,
      email: me.email ?? "",
      firstName: me.first_name ?? "",
      lastName: me.last_name ?? "",
      displayName: me.full_name ?? "",
      phone: me.phone ?? "",
      role,
    },
    canEditBusiness: !isDemo && canEditBusinessProfile(role),
    isDemo,
  };
}

/** Changes one business's profile. The business ID is checked against the caller's membership. */
export async function saveBusinessProfile(
  db: Db,
  userId: string,
  businessId: string,
  input: BusinessProfileInput,
): Promise<SettingsWriteResult> {
  const role = await requireActiveMembership(db, userId, businessId);
  if (isDemoBusiness(businessId)) {
    return { ok: false, message: "The demonstration business is fictional and can't be changed." };
  }
  if (!canEditBusinessProfile(role)) {
    return { ok: false, message: "Only owners and office managers can change business details." };
  }
  const saved = await db
    .from("businesses")
    .update({
      name: input.name,
      phone: blank(input.phone),
      email: blank(input.email),
      address_line1: blank(input.addressLine1),
      address_line2: blank(input.addressLine2),
      city: blank(input.city),
      state: blank(input.state),
      postal_code: blank(input.postalCode),
    })
    .eq("id", businessId)
    .select("id");
  if (saved.error) {
    console.error(`[data] business profile: ${saved.error.message}`);
    return { ok: false, message: "We couldn't save the business details. Please try again." };
  }
  // No row back means the database refused the change for this person.
  if (saved.data.length === 0) {
    return { ok: false, message: "Only owners and office managers can change business details." };
  }
  return { ok: true };
}

/** Changes the caller's own details. There is no way to name another person here. */
export async function saveAccount(db: Db, userId: string, input: AccountInput): Promise<SettingsWriteResult> {
  const saved = await db
    .from("profiles")
    .update({
      first_name: input.firstName,
      last_name: input.lastName,
      full_name: displayNameFor(input),
      phone: blank(input.phone),
    })
    .eq("id", userId)
    .select("id");
  if (saved.error || saved.data.length === 0) {
    if (saved.error) console.error(`[data] account: ${saved.error.message}`);
    return { ok: false, message: "We couldn't save your details. Please try again." };
  }
  return { ok: true };
}
