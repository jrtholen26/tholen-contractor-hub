import { Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";

import { FormField } from "@/components/common/form-field";
import { Notice } from "@/components/common/notice";
import { Panel } from "@/components/common/panel";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { fieldErrors } from "@/lib/auth/schemas";
import { customerSchema, type CustomerInput } from "@/lib/data/customers";

interface CustomerFormProps {
  initial: CustomerInput;
  submitLabel: string;
  /** Where Cancel goes. */
  cancel: ReactNode;
  /** Saves the validated values; returns a message to show when saving failed. */
  onSubmit: (values: CustomerInput) => Promise<string | null>;
}

/** Add and edit form for a customer, limited to the fields the customers table has. */
export function CustomerForm({ initial, submitLabel, cancel, onSubmit }: CustomerFormProps) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const update = (key: keyof CustomerInput, value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors(({ [key]: _cleared, ...rest }) => rest);
  };
  const field = (key: keyof CustomerInput) => ({
    value: values[key],
    onChange: (event: { target: { value: string } }) => update(key, event.target.value),
    error: errors[key],
  });

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    setFormError(null);
    const parsed = customerSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      setFormError("Check the highlighted fields and try again.");
      return;
    }
    setErrors({});
    setPending(true);
    try {
      const message = await onSubmit(parsed.data);
      if (message) setFormError(message);
    } catch (error) {
      console.error(error);
      setFormError("We couldn't save this customer. Please try again.");
    }
    setPending(false);
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="max-w-3xl space-y-5">
      {formError ? <Notice tone="error">{formError}</Notice> : null}
      <Panel title="Contact" bodyClassName="space-y-4 p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="name" label="Customer or contact name" autoComplete="off" {...field("name")} />
          <FormField id="company" label="Company (optional)" autoComplete="off" {...field("company")} />
          <FormField id="phone" label="Phone" type="tel" autoComplete="off" {...field("phone")} />
          <FormField id="email" label="Email" type="email" autoComplete="off" {...field("email")} />
        </div>
      </Panel>
      <Panel title="Address" bodyClassName="space-y-4 p-4 sm:p-5">
        <FormField id="addressLine1" label="Street address" autoComplete="off" {...field("addressLine1")} />
        <FormField id="addressLine2" label="Suite or unit" autoComplete="off" {...field("addressLine2")} />
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField id="city" label="City" autoComplete="off" {...field("city")} />
          <FormField id="state" label="State" autoComplete="off" {...field("state")} />
          <FormField id="postalCode" label="ZIP code" autoComplete="off" {...field("postalCode")} />
        </div>
      </Panel>
      <Panel title="Notes" bodyClassName="space-y-1.5 p-4 sm:p-5">
        <Label htmlFor="notes">Notes about this customer</Label>
        <Textarea
          id="notes"
          name="notes"
          rows={4}
          value={values.notes}
          onChange={(event) => update("notes", event.target.value)}
          aria-invalid={errors["notes"] ? true : undefined}
        />
        {errors["notes"] ? <p className="text-xs text-destructive">{errors["notes"]}</p> : null}
      </Panel>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button asChild variant="outline" type="button">
          {cancel}
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {pending ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

/** Shown in place of the form to people who may not change customers. */
export function CustomerReadOnlyNotice({ isDemo }: { isDemo: boolean }) {
  return (
    <div className="max-w-3xl space-y-4">
      <Notice tone="info">
        {isDemo
          ? "Demonstration customers are fictional and can't be changed."
          : "Only owners and office managers can add or change customers."}
      </Notice>
      <Button asChild variant="outline">
        <Link to="/customers">Back to customers</Link>
      </Button>
    </div>
  );
}
