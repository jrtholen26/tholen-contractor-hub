import { useState, type FormEvent } from "react";
import type { z } from "zod";

import { fieldErrors } from "@/lib/auth/schemas";
import type { SettingsWriteResult } from "@/lib/data/settings";

interface Options<T extends Record<string, string>> {
  /** The saved values; editing always starts from these. */
  saved: T;
  schema: z.ZodType<T>;
  save: (values: T) => Promise<SettingsWriteResult>;
  onSaved: () => Promise<void> | void;
}

/** View / edit state for one settings section: Edit opens the form, Cancel discards changes. */
export function useSettingsForm<T extends Record<string, string>>({ saved, schema, save, onSaved }: Options<T>) {
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState(saved);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const reset = (open: boolean) => {
    setValues(saved);
    setErrors({});
    setFormError(null);
    setEditing(open);
  };

  const field = (key: keyof T & string) => ({
    value: values[key],
    error: errors[key],
    disabled: pending,
    onChange: (event: { target: { value: string } }) => {
      setValues((current) => ({ ...current, [key]: event.target.value }));
      setErrors(({ [key]: _cleared, ...rest }) => rest);
    },
  });

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    setFormError(null);
    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      setFormError("Check the highlighted fields and try again.");
      return;
    }
    setErrors({});
    setPending(true);
    try {
      const result = await save(parsed.data);
      if (result.ok) {
        await onSaved();
        setEditing(false);
      } else setFormError(result.message);
    } catch (error) {
      console.error(error);
      setFormError("We couldn't save your changes. Please try again.");
    }
    setPending(false);
  };

  return { editing, pending, formError, field, submit, edit: () => reset(true), cancel: () => reset(false) };
}
