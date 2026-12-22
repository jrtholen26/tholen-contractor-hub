// Customer rules shared by the browser and the server: validation, how the form's fields map
// onto the existing customers table, and list search/filtering. Client-safe.
import { z } from "zod";

import type { Customer } from "./types";

const text = (max: number) => z.string().trim().max(max, `Use ${max} characters or fewer.`);

export const customerSchema = z.object({
  name: z.string().trim().min(1, "Enter the customer's name.").max(200, "Use 200 characters or fewer."),
  company: text(200),
  email: text(255).refine((value) => value === "" || z.string().email().safeParse(value).success, {
    message: "Enter a valid email address.",
  }),
  phone: text(40),
  addressLine1: text(200),
  addressLine2: text(200),
  city: text(120),
  state: text(120),
  postalCode: text(20),
  notes: text(4000),
});

export type CustomerInput = z.infer<typeof customerSchema>;

export const emptyCustomer: CustomerInput = {
  name: "",
  company: "",
  email: "",
  phone: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  postalCode: "",
  notes: "",
};

export type CustomerWriteResult = { ok: true; id: string } | { ok: false; message: string };

/** What a customer is called on job lists and page titles: the company when there is one. */
export const customerLabel = (customer: { name: string; company: string }) =>
  customer.company || customer.name;

const blank = (value: string) => (value === "" ? null : value);

/**
 * The table keeps one required name plus an optional contact. A customer with a company is
 * stored as commercial (company in name, the person in contact_name); without one, as
 * residential with the person in name.
 */
export function customerColumns(input: CustomerInput) {
  const names = input.company
    ? { customer_type: "commercial" as const, name: input.company, contact_name: input.name }
    : { customer_type: "residential" as const, name: input.name, contact_name: null };
  return {
    ...names,
    email: blank(input.email),
    phone: blank(input.phone),
    address_line1: blank(input.addressLine1),
    address_line2: blank(input.addressLine2),
    city: blank(input.city),
    state: blank(input.state),
    postal_code: blank(input.postalCode),
    notes: blank(input.notes),
  };
}

/** The reverse of customerColumns, for showing a stored record. */
export function customerNames(row: { customer_type: string; name: string; contact_name: string | null }) {
  return row.customer_type === "commercial" && row.contact_name
    ? { name: row.contact_name, company: row.name }
    : { name: row.name, company: "" };
}

export type CustomerStatusFilter = "all" | "active" | "inactive";

export const toStatusFilter = (value: string | undefined): CustomerStatusFilter =>
  value === "active" || value === "inactive" ? value : "all";

const digits = (value: string) => value.replace(/\D/g, "");

/** Search by name, company, email or phone (phone also by digits alone), plus a status filter. */
export function filterCustomers(customers: Customer[], query: string, status: CustomerStatusFilter): Customer[] {
  const needle = query.trim().toLowerCase();
  const needleDigits = digits(needle);
  return customers.filter((customer) => {
    if (status === "active" && !customer.isActive) return false;
    if (status === "inactive" && customer.isActive) return false;
    if (needle === "") return true;
    const haystack = [customer.name, customer.company, customer.email, customer.phone];
    if (haystack.some((value) => value.toLowerCase().includes(needle))) return true;
    return needleDigits.length >= 3 && digits(customer.phone).includes(needleDigits);
  });
}
