// Settings rules shared by the browser and the server: validation for the business profile
// and for a person's own account details. Client-safe.
import { z } from "zod";

import type { MembershipRole } from "./access";

const text = (max: number) => z.string().trim().max(max, `Use ${max} characters or fewer.`);
const optionalEmail = text(255).refine(
  (value) => value === "" || z.string().email().safeParse(value).success,
  { message: "Enter a valid email address." },
);

/** Digits with the usual separators, an optional leading + and an optional extension. */
export function isPhoneNumber(value: string): boolean {
  if (!/^\+?[\d\s().-]+(\s*(x|ext\.?)\s*\d{1,6})?$/i.test(value)) return false;
  const digits = value.replace(/\D/g, "").length;
  return digits >= 7 && digits <= 21;
}
const optionalPhone = text(40).refine((value) => value === "" || isPhoneNumber(value), {
  message: "Enter a valid phone number, such as (555) 010-0142.",
});

export const businessProfileSchema = z.object({
  name: z.string().trim().min(1, "Enter the business name.").max(120, "Use 120 characters or fewer."),
  phone: optionalPhone,
  email: optionalEmail,
  addressLine1: text(200),
  addressLine2: text(200),
  city: text(120),
  state: text(120),
  postalCode: text(20).refine((value) => value === "" || /^[A-Za-z0-9][A-Za-z0-9 -]{2,}$/.test(value), {
    message: "Enter a valid ZIP code.",
  }),
});
export type BusinessProfileInput = z.infer<typeof businessProfileSchema>;

export const accountSchema = z.object({
  firstName: z.string().trim().min(1, "Enter your first name.").max(100, "Use 100 characters or fewer."),
  lastName: z.string().trim().min(1, "Enter your last name.").max(100, "Use 100 characters or fewer."),
  /** What the rest of the team sees. Blank means first and last name together. */
  displayName: text(200),
  phone: optionalPhone,
});
export type AccountInput = z.infer<typeof accountSchema>;

export interface BusinessProfile extends BusinessProfileInput {
  id: string;
  businessType: string;
}

export interface AccountProfile extends AccountInput {
  id: string;
  email: string;
  role: MembershipRole;
}

export interface SettingsData {
  business: BusinessProfile;
  account: AccountProfile;
  /** Decided by the server from the person's role; the database enforces the same rule. */
  canEditBusiness: boolean;
  isDemo: boolean;
}

export type SettingsWriteResult = { ok: true } | { ok: false; message: string };

/** Owners and office managers maintain the business profile; field employees only read it. */
export const canEditBusinessProfile = (role: MembershipRole) => role === "owner" || role === "office_manager";

/** The name shown to the team: the chosen display name, otherwise first and last name. */
export const displayNameFor = (input: Pick<AccountInput, "firstName" | "lastName" | "displayName">) =>
  input.displayName || `${input.firstName} ${input.lastName}`.trim();

/** Starting values for accounts created before first and last names were kept separately. */
export function splitName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return { firstName: parts[0] ?? "", lastName: parts.slice(1).join(" ") };
}

export const businessProfileValues = (business: BusinessProfile): BusinessProfileInput => ({
  name: business.name,
  phone: business.phone,
  email: business.email,
  addressLine1: business.addressLine1,
  addressLine2: business.addressLine2,
  city: business.city,
  state: business.state,
  postalCode: business.postalCode,
});

export function accountValues(account: AccountProfile): AccountInput {
  const fallback = splitName(account.displayName);
  return {
    firstName: account.firstName || fallback.firstName,
    lastName: account.lastName || (account.firstName ? "" : fallback.lastName),
    displayName: account.displayName,
    phone: account.phone,
  };
}
