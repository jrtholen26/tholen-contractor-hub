import { useQueryClient } from "@tanstack/react-query";
import { Camera, CircleCheck, ImageIcon, Images, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";

import { FormField } from "@/components/common/form-field";
import { Notice } from "@/components/common/notice";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  EXPENSE_CATEGORIES,
  centsToInput,
  emptyExpenseForm,
  expenseCategoryLabels,
  formatCents,
  localDate,
  parseAmount,
  parseExpenseForm,
  type ExpenseFieldErrors,
  type ExpenseFormValues,
  type MyExpense,
} from "@/lib/data/expenses";
import { businessKey } from "@/lib/data/queries";
import { addExpense, fixExpense, getReceiptLink } from "@/lib/data/repository";
import { prepareReceiptPhoto } from "@/lib/receipt-photo";
import { cn } from "@/lib/utils";

interface ExpenseSheetProps {
  businessId: string;
  job: { id: string; number: string; title: string };
  /** Given when a rejected expense is being corrected; absent for a new expense. */
  expense?: MyExpense;
  onClose: () => void;
}

const field = "h-12 text-base md:text-base";

/**
 * Add an expense, or correct a rejected one, in one screen: photo first, then five fields.
 * It fills the phone screen and sits as a dialog on wider ones. Render it only while open, so
 * every opening starts clean.
 */
export function ExpenseSheet({ businessId, job, expense, onClose }: ExpenseSheetProps) {
  const queryClient = useQueryClient();
  const today = localDate();
  const fixing = expense !== undefined;

  const [step, setStep] = useState<"pick" | "form" | "done">(fixing ? "form" : "pick");
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [currentReceipt, setCurrentReceipt] = useState<string | null>(null);
  const [values, setValues] = useState<ExpenseFormValues>(() =>
    expense
      ? {
          amount: centsToInput(expense.amountCents),
          vendor: expense.vendor,
          description: expense.description,
          purchaseDate: expense.purchaseDate,
          category: expense.category,
        }
      : emptyExpenseForm(today),
  );
  const [errors, setErrors] = useState<ExpenseFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<{ amountCents: number; vendor: string } | null>(null);

  const cameraInput = useRef<HTMLInputElement>(null);
  const libraryInput = useRef<HTMLInputElement>(null);
  const amountInput = useRef<HTMLInputElement>(null);

  // The preview address belongs to this screen; release it when the photo changes or it closes.
  const photoUrl = photo?.url;
  useEffect(() => (photoUrl ? () => URL.revokeObjectURL(photoUrl) : undefined), [photoUrl]);

  // When correcting, show the receipt that is already on file.
  const expenseId = expense?.id;
  useEffect(() => {
    if (!expenseId) return;
    let current = true;
    getReceiptLink(businessId, expenseId)
      .then((link) => {
        if (current && link.ok) setCurrentReceipt(link.url);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [businessId, expenseId]);

  const set = <K extends keyof ExpenseFormValues>(key: K, value: ExpenseFormValues[K]) => {
    setValues((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => {
      const { [key]: _cleared, ...rest } = previous;
      return rest;
    });
    setFormError(null);
  };

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // choosing the same file again must still count as a change
    if (!file) return;
    setPreparing(true);
    setPhotoError(null);
    const prepared = await prepareReceiptPhoto(file);
    setPreparing(false);
    if (!prepared.ok) {
      setPhotoError(prepared.message);
      return;
    }
    setPhoto({ blob: prepared.blob, url: URL.createObjectURL(prepared.blob) });
    setErrors((previous) => {
      const { photo: _cleared, ...rest } = previous;
      return rest;
    });
    setFormError(null);
    if (step === "pick") {
      setStep("form");
      // Straight to the amount, so the keypad is already up.
      requestAnimationFrame(() => amountInput.current?.focus());
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending) return;
    const parsed = parseExpenseForm(values, today);
    const missingPhoto = !fixing && !photo;
    if (!parsed.ok || missingPhoto) {
      setErrors({
        ...(parsed.ok ? {} : parsed.errors),
        ...(missingPhoto ? { photo: "Add a photo of the receipt first." } : {}),
      });
      return;
    }
    setSending(true);
    setFormError(null);
    try {
      const result = expense
        ? await fixExpense(businessId, expense.id, values, photo?.blob ?? null)
        : await addExpense(businessId, job.id, values, photo?.blob ?? null);
      if (result.ok) {
        await queryClient.invalidateQueries({ queryKey: businessKey(businessId) });
        setSent({ amountCents: parsed.data.amountCents, vendor: parsed.data.vendor });
        setStep("done");
      } else if (result.field === "photo") {
        setPhotoError(result.message);
      } else {
        setFormError(result.message);
      }
    } catch (problem) {
      console.error(problem);
      setFormError("We couldn't send the expense. Check your connection and try again.");
    }
    setSending(false);
  };

  const another = () => {
    setPhoto(null);
    setValues(emptyExpenseForm(today));
    setErrors({});
    setFormError(null);
    setPhotoError(null);
    setSent(null);
    setStep("pick");
  };

  const photoButtons = (compact: boolean) => (
    <div className={cn("grid gap-3", compact ? "grid-cols-2" : "grid-cols-1")}>
      <Button
        type="button"
        variant={compact ? "outline" : "default"}
        disabled={preparing || sending}
        className={cn(compact ? "h-11 gap-1.5 px-2" : "h-16 text-base")}
        onClick={() => cameraInput.current?.click()}
      >
        <Camera aria-hidden="true" />
        {compact ? "Retake photo" : "Take photo"}
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={preparing || sending}
        className={cn(compact ? "h-11 gap-1.5 px-2" : "h-16 text-base")}
        onClick={() => libraryInput.current?.click()}
      >
        <Images aria-hidden="true" />
        {compact ? "Choose another" : "Choose from library"}
      </Button>
    </div>
  );

  const title = step === "done" ? (fixing ? "Expense resubmitted" : "Expense submitted") : fixing ? "Fix and resubmit" : "Add expense";
  const shownPhoto = photo?.url ?? currentReceipt;
  const amountPreview = parseAmount(values.amount);

  return (
    <Dialog open onOpenChange={(open) => (open || sending ? undefined : onClose())}>
      <DialogContent
        aria-busy={sending || preparing}
        className="left-0 top-0 flex h-dvh max-h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden border-0 p-0 sm:left-[50%] sm:top-[50%] sm:h-auto sm:max-h-[92dvh] sm:max-w-md sm:translate-x-[-50%] sm:translate-y-[-50%] sm:rounded-lg sm:border [&>button]:hidden"
      >
        <div className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-2">
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate text-base font-semibold">{title}</DialogTitle>
            <DialogDescription className="truncate text-xs">
              {job.number ? `Job ${job.number} · ${job.title}` : "Your expense"}
            </DialogDescription>
          </div>
          <button
            type="button"
            disabled={sending}
            onClick={onClose}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-hidden hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            <X className="size-5" aria-hidden="true" />
            <span className="sr-only">Close</span>
          </button>
        </div>

        <input
          ref={cameraInput}
          data-testid="receipt-camera"
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={choose}
        />
        <input
          ref={libraryInput}
          data-testid="receipt-library"
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={choose}
        />

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5">
          {step === "pick" ? (
            <div className="mx-auto max-w-sm space-y-5">
              <p className="text-base text-foreground">Start with a photo of the receipt.</p>
              {photoButtons(false)}
              {preparing ? (
                <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Preparing photo…
                </p>
              ) : null}
              {photoError ? <Notice tone="error">{photoError}</Notice> : null}
            </div>
          ) : null}

          {step === "form" ? (
            <form onSubmit={submit} noValidate className="mx-auto max-w-sm space-y-4">
              {expense?.rejectionReason ? (
                <Notice tone="error">
                  <span className="font-medium">Rejected:</span> {expense.rejectionReason}
                </Notice>
              ) : null}

              <section aria-label="Receipt photo" className="space-y-3 rounded-lg border border-border bg-card p-3">
                <div className="flex items-center gap-3">
                  {shownPhoto ? (
                    <img
                      src={shownPhoto}
                      alt="Receipt"
                      width={64}
                      height={64}
                      className="size-16 shrink-0 rounded-md border border-border bg-secondary object-cover"
                    />
                  ) : (
                    <span className="flex size-16 shrink-0 items-center justify-center rounded-md border border-border bg-secondary text-muted-foreground">
                      <ImageIcon className="size-6" aria-hidden="true" />
                    </span>
                  )}
                  <p className="min-w-0 text-sm text-muted-foreground">
                    {preparing
                      ? "Preparing photo…"
                      : photo
                        ? fixing
                          ? "New receipt photo ready."
                          : "Receipt photo ready."
                        : fixing
                          ? "The receipt already on file is kept unless you add a new photo."
                          : "No photo yet."}
                  </p>
                </div>
                {photoButtons(true)}
                {photoError || errors.photo ? <Notice tone="error">{photoError ?? errors.photo}</Notice> : null}
              </section>

              <div className="space-y-1.5">
                <Label htmlFor="expense-amount">Amount</Label>
                <div className="relative">
                  <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-base text-muted-foreground" aria-hidden="true">
                    $
                  </span>
                  <input
                    ref={amountInput}
                    id="expense-amount"
                    name="amount"
                    inputMode="decimal"
                    autoComplete="off"
                    enterKeyHint="next"
                    placeholder="0.00"
                    value={values.amount}
                    onChange={(event) => set("amount", event.target.value)}
                    aria-invalid={errors.amount ? true : undefined}
                    aria-describedby={errors.amount ? "expense-amount-error" : undefined}
                    className={cn(
                      "flex h-12 w-full rounded-md border border-input bg-transparent pl-7 pr-3 text-lg font-medium tabular-nums shadow-sm outline-hidden placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-ring",
                      errors.amount && "border-destructive",
                    )}
                  />
                </div>
                {errors.amount ? (
                  <p id="expense-amount-error" className="text-xs text-destructive">
                    {errors.amount}
                  </p>
                ) : null}
              </div>

              <FormField
                id="expense-vendor"
                label="Vendor or store"
                value={values.vendor}
                maxLength={200}
                autoComplete="off"
                enterKeyHint="next"
                className={field}
                error={errors.vendor}
                onChange={(event) => set("vendor", event.target.value)}
              />
              <FormField
                id="expense-description"
                label="Description"
                placeholder="What was bought?"
                value={values.description}
                maxLength={1000}
                autoComplete="off"
                enterKeyHint="done"
                className={field}
                error={errors.description}
                onChange={(event) => set("description", event.target.value)}
              />
              <FormField
                id="expense-date"
                label="Purchase date"
                type="date"
                max={today}
                value={values.purchaseDate}
                className={field}
                error={errors.purchaseDate}
                onChange={(event) => set("purchaseDate", event.target.value)}
              />

              <div className="space-y-1.5">
                <p id="expense-category-label" className="text-sm font-medium leading-none text-foreground">
                  Category
                </p>
                <div role="radiogroup" aria-labelledby="expense-category-label" className="grid grid-cols-2 gap-2">
                  {EXPENSE_CATEGORIES.map((category) => {
                    const selected = values.category === category;
                    return (
                      <button
                        key={category}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => set("category", category)}
                        className={cn(
                          "h-12 rounded-md border text-base font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                          selected
                            ? "border-primary bg-primary/15 text-foreground"
                            : "border-border bg-transparent text-muted-foreground hover:bg-secondary",
                        )}
                      >
                        {expenseCategoryLabels[category]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {formError ? <Notice tone="error">{formError}</Notice> : null}

              {sending ? (
                <div role="status" className="space-y-2">
                  <p className="text-sm text-muted-foreground">
                    {photo ? "Uploading the receipt and saving your expense…" : "Saving your expense…"}
                  </p>
                  <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                    <div className="h-full w-full animate-pulse rounded-full bg-primary" />
                  </div>
                </div>
              ) : null}

              <Button type="submit" disabled={sending || preparing} className="h-12 w-full text-base">
                {sending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
                {fixing ? "Resubmit expense" : "Submit expense"}
                {!sending && amountPreview !== null ? ` · ${formatCents(amountPreview)}` : null}
              </Button>
            </form>
          ) : null}

          {step === "done" && sent ? (
            <div className="mx-auto flex max-w-sm flex-col items-center pt-8 text-center">
              <CircleCheck className="size-14 text-success" aria-hidden="true" />
              <p role="status" className="mt-4 text-lg font-semibold text-foreground">
                {formatCents(sent.amountCents)} at {sent.vendor}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {fixing ? "Sent back for review." : "Sent for review."} You can follow it under Expenses.
              </p>
              <div className="mt-8 grid w-full gap-3">
                <Button type="button" className="h-12 text-base" onClick={onClose}>
                  Done
                </Button>
                {fixing ? null : (
                  <Button type="button" variant="outline" className="h-12 text-base" onClick={another}>
                    Add another expense
                  </Button>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
