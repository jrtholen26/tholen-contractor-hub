import { KeyRound, Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { FormField } from "@/components/common/form-field";
import { Notice } from "@/components/common/notice";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { changePassword } from "@/lib/auth/change-password";
import { changePasswordSchema, fieldErrors } from "@/lib/auth/schemas";

const empty = { currentPassword: "", password: "", confirmPassword: "" };

/** Change Password: asks for the current password before accepting a new one. */
export function ChangePasswordDialog() {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const change = (next: boolean) => {
    if (pending) return;
    setOpen(next);
    setValues(empty);
    setErrors({});
    setFormError(null);
  };
  const field = (key: keyof typeof empty) => ({
    value: values[key],
    error: errors[key],
    disabled: pending,
    type: "password",
    onChange: (event: { target: { value: string } }) => {
      setValues((current) => ({ ...current, [key]: event.target.value }));
      setErrors(({ [key]: _cleared, ...rest }) => rest);
    },
  });

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    setFormError(null);
    const parsed = changePasswordSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setPending(true);
    let result: Awaited<ReturnType<typeof changePassword>>;
    try {
      result = await changePassword(parsed.data.currentPassword, parsed.data.password);
    } catch (error) {
      console.error(error instanceof Error ? error.message : "Password change failed");
      result = { ok: false, field: null, message: "We couldn't change your password. Please try again." };
    }
    setPending(false);
    if (result.ok) {
      setOpen(false);
      setValues(empty);
      toast.success("Your password was changed");
    } else if (result.field) setErrors({ [result.field]: result.message });
    else setFormError(result.message);
  };

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <KeyRound aria-hidden="true" />
          Change password
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change password</DialogTitle>
          <DialogDescription>
            Enter your current password, then a new one of at least 8 characters. Other devices are signed out.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="space-y-4">
          {formError ? <Notice tone="error">{formError}</Notice> : null}
          <FormField id="current-password" label="Current password" autoComplete="current-password" {...field("currentPassword")} />
          <FormField id="new-password" label="New password" autoComplete="new-password" {...field("password")} />
          <FormField id="confirm-new-password" label="Confirm new password" autoComplete="new-password" {...field("confirmPassword")} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => change(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
              {pending ? "Saving…" : "Save new password"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
