import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";

import { FormField } from "@/components/common/form-field";
import { FullPageStatus } from "@/components/common/full-page-status";
import { Notice } from "@/components/common/notice";
import { AuthLayout } from "@/components/layout/auth-layout";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { authErrorMessage, linkErrorFromHash } from "@/lib/auth/messages";
import { clearPasswordRecovery, isPasswordRecovery } from "@/lib/auth/recovery";
import { fieldErrors, resetPasswordSchema } from "@/lib/auth/schemas";

/** True when this session was opened by a password-reset link, per the token's sign-in methods. */
function openedByResetLink(accessToken: string): boolean {
  try {
    const payload = accessToken.split(".")[1] ?? "";
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const claims = JSON.parse(json) as { amr?: { method?: string }[] };
    return (claims.amr ?? []).some((entry) => entry.method === "recovery");
  } catch {
    return false;
  }
}

// Public on purpose: the reset link itself signs the person in, so this page cannot sit
// behind the sign-in gate. The form appears only for a session a reset link opened.
export const Route = createFileRoute("/reset-password")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Choose a new password — Tholen Contractor Hub" },
      { name: "description", content: "Choose a new password for your Tholen Contractor Hub account." },
      { property: "og:title", content: "Choose a new password — Tholen Contractor Hub" },
      { property: "og:description", content: "Choose a new password for your Tholen Contractor Hub account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: async () => {
    const linkError = linkErrorFromHash(window.location.hash);
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    return { linkError, canReset: Boolean(token && (isPasswordRecovery() || openedByResetLink(token))) };
  },
  pendingComponent: () => <FullPageStatus>Checking your reset link…</FullPageStatus>,
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const { linkError, canReset } = Route.useLoaderData();
  const navigate = useNavigate();
  const [values, setValues] = useState({ password: "", confirmPassword: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    setFormError(null);
    const parsed = resetPasswordSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setPending(true);
    const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
    setPending(false);
    if (error) setFormError(authErrorMessage(error));
    else {
      clearPasswordRecovery();
      setDone(true);
    }
  };

  return (
    <AuthLayout>
      <h1 className="text-xl font-semibold tracking-tight text-foreground">Choose a new password</h1>
      {done ? (
        <>
          <Notice tone="success" className="mt-6">
            Your password has been changed. Use it the next time you sign in.
          </Notice>
          <Button className="mt-6 w-full" onClick={() => void navigate({ to: "/", replace: true })}>
            Continue to your workspace
          </Button>
        </>
      ) : !canReset ? (
        <>
          <Notice tone="error" className="mt-6">
            {linkError ?? "This page only works from a password reset link. Request a new one to continue."}
          </Notice>
          <Button asChild className="mt-6 w-full">
            <Link to="/auth/forgot-password">Request a new link</Link>
          </Button>
        </>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
          <p className="text-sm text-muted-foreground">Use at least 8 characters.</p>
          {formError ? <Notice tone="error">{formError}</Notice> : null}
          <FormField
            id="password"
            label="New password"
            type="password"
            autoComplete="new-password"
            value={values.password}
            onChange={(event) => setValues({ ...values, password: event.target.value })}
            error={errors["password"]}
          />
          <FormField
            id="confirmPassword"
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            value={values.confirmPassword}
            onChange={(event) => setValues({ ...values, confirmPassword: event.target.value })}
            error={errors["confirmPassword"]}
          />
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {pending ? "Saving…" : "Save new password"}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
