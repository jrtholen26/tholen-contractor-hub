import { describe, expect, it } from "vitest";

import {
  canFixExpense,
  centsToInput,
  emptyExpenseForm,
  formatCents,
  localDate,
  parseAmount,
  parseExpenseForm,
} from "@/lib/data/expenses";

describe("expense form rules", () => {
  it("reads amounts as cents and refuses anything that is not money", () => {
    expect(parseAmount("45.99")).toBe(4599);
    expect(parseAmount("45")).toBe(4500);
    expect(parseAmount(" $1,245.5 ")).toBe(124550);
    expect(parseAmount("0.01")).toBe(1);
    expect(parseAmount("1000000")).toBe(100_000_000);
    for (const bad of ["", "0", "0.00", "-5", "abc", "4.999", "1000000.01", "1e3", "12.", ".50"]) {
      expect(parseAmount(bad)).toBeNull();
    }
    expect(formatCents(124550)).toBe("$1,245.50");
    expect(centsToInput(4500)).toBe("45.00");
  });

  it("starts with today's date and Materials", () => {
    expect(localDate(new Date(2026, 0, 5, 23, 30))).toBe("2026-01-05");
    expect(emptyExpenseForm("2026-01-05")).toMatchObject({ purchaseDate: "2026-01-05", category: "materials", amount: "" });
  });

  it("requires amount, vendor and description, and a purchase date that is not in the future", () => {
    const good = { amount: "45.99", vendor: " Harbor Supply ", description: " Copper fittings ", purchaseDate: "2026-01-05", category: "other" as const };
    expect(parseExpenseForm(good, "2026-01-05")).toEqual({
      ok: true,
      data: { amountCents: 4599, vendor: "Harbor Supply", description: "Copper fittings", purchaseDate: "2026-01-05", category: "other" },
    });
    const empty = parseExpenseForm({ ...emptyExpenseForm("2026-01-05"), purchaseDate: "" }, "2026-01-05");
    expect(empty.ok).toBe(false);
    if (!empty.ok) {
      expect(empty.errors).toEqual({
        amount: "Enter the amount.",
        vendor: "Enter the vendor or store.",
        description: "Say what was bought.",
        purchaseDate: "Choose the purchase date.",
      });
    }
    const future = parseExpenseForm({ ...good, purchaseDate: "2026-01-06" }, "2026-01-05");
    expect(future).toEqual({ ok: false, errors: { purchaseDate: "The purchase date can't be in the future." } });
    expect(parseExpenseForm({ ...good, purchaseDate: "2026-02-30" }, "2026-12-31").ok).toBe(false);
    expect(parseExpenseForm({ ...good, amount: "12.345" }, "2026-01-05")).toEqual({
      ok: false,
      errors: { amount: "Enter an amount such as 45.99." },
    });
  });

  it("only rejected expenses can be corrected", () => {
    expect(canFixExpense("rejected")).toBe(true);
    for (const status of ["submitted", "approved", "voided"] as const) expect(canFixExpense(status)).toBe(false);
  });
});
