import { describe, expect, it } from "vitest";

import { changePasswordSchema } from "@/lib/auth/schemas";
import {
  accountSchema,
  accountValues,
  businessProfileSchema,
  canEditBusinessProfile,
  displayNameFor,
  isPhoneNumber,
} from "@/lib/data/settings";

const business = {
  name: "Harbor Plumbing",
  phone: "",
  email: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  postalCode: "",
};
const messages = (result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  result.error?.issues.map((issue) => String(issue.path[0])) ?? [];

describe("settings rules", () => {
  it("owners and office managers edit the business profile; field employees only view it", () => {
    expect(canEditBusinessProfile("owner")).toBe(true);
    expect(canEditBusinessProfile("office_manager")).toBe(true);
    expect(canEditBusinessProfile("field_employee")).toBe(false);
  });

  it("business profile: the name is required, email and phone must be well formed when given", () => {
    expect(businessProfileSchema.safeParse(business).success).toBe(true);
    expect(messages(businessProfileSchema.safeParse({ ...business, name: "   " }))).toEqual(["name"]);
    expect(messages(businessProfileSchema.safeParse({ ...business, email: "office@" }))).toEqual(["email"]);
    expect(messages(businessProfileSchema.safeParse({ ...business, phone: "call me" }))).toEqual(["phone"]);
    expect(messages(businessProfileSchema.safeParse({ ...business, postalCode: "!" }))).toEqual(["postalCode"]);
    const full = businessProfileSchema.parse({
      ...business,
      name: "  Harbor Plumbing  ",
      email: "office@harbor.example",
      phone: "(555) 010-0142",
      postalCode: "50643-1234",
    });
    expect(full.name).toBe("Harbor Plumbing");
  });

  it("phone numbers: digits with the usual separators and an optional extension", () => {
    for (const ok of ["(555) 010-0142", "555.010.0142", "+1 555 010 0142", "555-010-0142 ext 12", "5550100142"]) {
      expect(isPhoneNumber(ok), ok).toBe(true);
    }
    for (const bad of ["12345", "phone", "555-CALL-NOW", "555 010 0142 <script>"]) {
      expect(isPhoneNumber(bad), bad).toBe(false);
    }
  });

  it("account: first and last name are required; the display name falls back to them", () => {
    const base = { firstName: "Dana", lastName: "Reyes", displayName: "", phone: "" };
    expect(accountSchema.safeParse(base).success).toBe(true);
    expect(messages(accountSchema.safeParse({ ...base, firstName: "" }))).toEqual(["firstName"]);
    expect(messages(accountSchema.safeParse({ ...base, lastName: " " }))).toEqual(["lastName"]);
    expect(messages(accountSchema.safeParse({ ...base, phone: "abc" }))).toEqual(["phone"]);
    expect(displayNameFor(base)).toBe("Dana Reyes");
    expect(displayNameFor({ ...base, displayName: "D. Reyes" })).toBe("D. Reyes");
  });

  it("accounts saved before first and last names existed start the form from the saved name", () => {
    const account = { id: "1", email: "d@example.com", role: "owner" as const, phone: "" };
    expect(accountValues({ ...account, firstName: "", lastName: "", displayName: "Dana Maria Reyes" })).toMatchObject({
      firstName: "Dana",
      lastName: "Maria Reyes",
      displayName: "Dana Maria Reyes",
    });
    expect(accountValues({ ...account, firstName: "Dana", lastName: "Reyes", displayName: "Boss" })).toMatchObject({
      firstName: "Dana",
      lastName: "Reyes",
      displayName: "Boss",
    });
  });

  it("changing a password needs the current one, a matching confirmation and a different new one", () => {
    const base = { currentPassword: "old-secret-1", password: "new-secret-2", confirmPassword: "new-secret-2" };
    expect(changePasswordSchema.safeParse(base).success).toBe(true);
    expect(messages(changePasswordSchema.safeParse({ ...base, currentPassword: "" }))).toEqual(["currentPassword"]);
    expect(messages(changePasswordSchema.safeParse({ ...base, confirmPassword: "other" }))).toEqual(["confirmPassword"]);
    expect(messages(changePasswordSchema.safeParse({ ...base, password: "short", confirmPassword: "short" }))).toEqual(["password"]);
    expect(
      messages(changePasswordSchema.safeParse({ ...base, password: "old-secret-1", confirmPassword: "old-secret-1" })),
    ).toEqual(["password"]);
  });
});
