// Job expense rules shared by the browser and the server: what an expense form may contain,
// how money is read and shown, and who may correct what. Client-safe.
import { z } from "zod";

export const EXPENSE_CATEGORIES = ["materials", "other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export const expenseCategoryLabels: Record<ExpenseCategory, string> = { materials: "Materials", other: "Other" };

export const EXPENSE_STATUSES = ["submitted", "approved", "rejected", "voided"] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];
export const expenseStatusLabels: Record<ExpenseStatus, string> = {
  submitted: "Submitted",
  approved: "Approved",
  rejected: "Rejected",
  voided: "Voided",
};

/** The upload limit, and what every stored receipt is reduced to. */
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
export const RECEIPT_MAX_EDGE = 1600;
export const RECEIPT_QUALITY = 75;
export const MAX_AMOUNT_CENTS = 100_000_000;

/** "45", "45.9", "$1,245.99" → cents; null when it is not a positive amount of money. */
export function parseAmount(text: string): number | null {
  const cleaned = text.trim().replace(/^\$/, "").replace(/,/g, "").trim();
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole = "0", fraction = ""] = cleaned.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return cents >= 1 && cents <= MAX_AMOUNT_CENTS ? cents : null;
}

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const formatCents = (cents: number) => dollars.format(cents / 100);
/** Cents as the text a person would type back into the amount box. */
export const centsToInput = (cents: number) => (cents / 100).toFixed(2);

/** Today's date where the person is, as YYYY-MM-DD. */
export function localDate(now: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const isRealDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export interface ExpenseFormValues {
  amount: string;
  vendor: string;
  description: string;
  purchaseDate: string;
  category: ExpenseCategory;
}
export const emptyExpenseForm = (today: string): ExpenseFormValues => ({
  amount: "",
  vendor: "",
  description: "",
  purchaseDate: today,
  category: "materials",
});

export interface ExpenseInput {
  amountCents: number;
  vendor: string;
  description: string;
  purchaseDate: string;
  category: ExpenseCategory;
}

/**
 * `latestDate` is the last purchase date accepted: today for the person filling in the form,
 * and one day later on the server, which cannot know their time zone.
 */
export const expenseSchema = (latestDate: string) =>
  z.object({
    amount: z.string().transform((value, context) => {
      const cents = parseAmount(value);
      if (cents === null) {
        context.addIssue({
          code: "custom",
          message: value.trim() === "" ? "Enter the amount." : "Enter an amount such as 45.99.",
        });
        return z.NEVER;
      }
      return cents;
    }),
    vendor: z.string().trim().min(1, "Enter the vendor or store.").max(200, "Use 200 characters or fewer."),
    description: z.string().trim().min(1, "Say what was bought.").max(1000, "Use 1,000 characters or fewer."),
    purchaseDate: z
      .string()
      .refine(isRealDate, "Choose the purchase date.")
      .refine((value) => value >= "2000-01-01", "Choose a more recent date.")
      .refine((value) => value <= latestDate, "The purchase date can't be in the future."),
    category: z.enum(EXPENSE_CATEGORIES, { message: "Choose Materials or Other." }),
  });

export type ExpenseFieldErrors = Partial<Record<keyof ExpenseFormValues | "photo", string>>;

export function parseExpenseForm(
  values: ExpenseFormValues,
  latestDate: string,
): { ok: true; data: ExpenseInput } | { ok: false; errors: ExpenseFieldErrors } {
  const parsed = expenseSchema(latestDate).safeParse(values);
  if (!parsed.success) {
    const errors: ExpenseFieldErrors = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "amount") as keyof ExpenseFormValues;
      errors[key] ??= issue.message;
    }
    return { ok: false, errors };
  }
  const { amount, ...rest } = parsed.data;
  return { ok: true, data: { amountCents: amount, ...rest } };
}

/** One of the signed-in person's own expenses. */
export interface MyExpense {
  id: string;
  jobId: string;
  /** Empty when the job is no longer visible to this person. */
  jobNumber: string;
  jobTitle: string;
  vendor: string;
  description: string;
  purchaseDate: string;
  amountCents: number;
  category: ExpenseCategory;
  status: ExpenseStatus;
  rejectionReason: string;
  hasReceipt: boolean;
  submittedAt: string;
}
export interface MyExpensesResult {
  isDemo: boolean;
  expenses: MyExpense[];
}

/** People may correct and resubmit only their own rejected expenses. */
export const canFixExpense = (status: ExpenseStatus) => status === "rejected";

export type ExpenseWriteResult = { ok: true; id: string } | { ok: false; message: string; field?: "photo" };
export type ReceiptLinkResult = { ok: true; url: string } | { ok: false; message: string };

export type ReceiptProblem = "empty" | "too_large" | "unsupported" | "malformed" | "dimensions";
export const receiptProblemMessages: Record<ReceiptProblem, string> = {
  empty: "That photo is empty. Take the photo again.",
  too_large: "That photo is larger than 5 MB. Take the photo again or choose a smaller one.",
  unsupported: "That file isn't a photo we can read. Take a photo, or choose a JPEG or PNG picture.",
  malformed: "That photo is damaged and can't be read. Take the photo again.",
  dimensions: "That photo is too large to process. Take the photo again.",
};
