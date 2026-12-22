import { describe, expect, it } from "vitest";

import {
  customerColumns,
  customerNames,
  customerSchema,
  emptyCustomer,
  filterCustomers,
} from "@/lib/data/customers";
import type { Customer } from "@/lib/data/types";

const customer = (over: Partial<Customer>): Customer => ({
  id: "1",
  name: "Joan Hartwell",
  company: "",
  phone: "",
  email: "",
  city: "",
  isActive: true,
  ...over,
});

describe("customer form rules", () => {
  it("requires a name and a well-formed email, and nothing else", () => {
    expect(customerSchema.safeParse({ ...emptyCustomer, name: "Joan" }).success).toBe(true);
    expect(customerSchema.safeParse({ ...emptyCustomer, name: "   " }).success).toBe(false);
    expect(customerSchema.safeParse({ ...emptyCustomer, name: "Joan", email: "joan@" }).success).toBe(false);
    expect(customerSchema.safeParse({ ...emptyCustomer, name: "Joan", email: " joan@example.com " }).success).toBe(true);
  });

  it("stores a company as the customer with the person as its contact, and reads it back", () => {
    const withCompany = customerColumns({ ...emptyCustomer, name: "Chris Bellamy", company: "Bellamy Builders" });
    expect(withCompany).toMatchObject({ customer_type: "commercial", name: "Bellamy Builders", contact_name: "Chris Bellamy", email: null });
    expect(customerNames(withCompany)).toEqual({ name: "Chris Bellamy", company: "Bellamy Builders" });

    const person = customerColumns({ ...emptyCustomer, name: "Priya Nair" });
    expect(person).toMatchObject({ customer_type: "residential", name: "Priya Nair", contact_name: null });
    expect(customerNames(person)).toEqual({ name: "Priya Nair", company: "" });
  });
});

describe("customer search and filter", () => {
  const list = [
    customer({ id: "1", name: "Joan Hartwell", email: "joan@hartwell.example", phone: "(555) 010-0111" }),
    customer({ id: "2", name: "Chris Bellamy", company: "Bellamy Builders", phone: "(555) 010-0158" }),
    customer({ id: "3", name: "Tom Rasmussen", isActive: false }),
  ];
  const ids = (q: string, status: "all" | "active" | "inactive" = "all") =>
    filterCustomers(list, q, status).map((item) => item.id);

  it("searches name, company, email and phone", () => {
    expect(ids("hartw")).toEqual(["1"]);
    expect(ids("BUILDERS")).toEqual(["2"]);
    expect(ids("joan@")).toEqual(["1"]);
    expect(ids("5550100158")).toEqual(["2"]);
    expect(ids("nobody")).toEqual([]);
    expect(ids("  ")).toEqual(["1", "2", "3"]);
  });

  it("filters active and inactive customers", () => {
    expect(ids("", "active")).toEqual(["1", "2"]);
    expect(ids("", "inactive")).toEqual(["3"]);
    expect(ids("tom", "active")).toEqual([]);
  });
});
