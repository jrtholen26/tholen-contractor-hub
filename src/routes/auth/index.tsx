import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";

import { FormField } from "@/components/common/form-field";
import { Notice } from "@/components/common/notice";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { authErrorMessage, linkErrorFromHash } from "@/lib/auth/messages";
import { getPendingInvitation } from "@/lib/auth/pending-invitation";
import { fieldErrors, signInSchema } from "@/lib/auth/schemas";

export const Route = createFileRoute("/auth/")({
  head: () => ({
    meta: [
      { title: "Sign in — Tholen Contractor Hub" },
      { name: "description", content: "Sign in to your Tholen Contractor Hub workspace." },
      { property: "og:title", content: "Sign in — Tholen Contractor Hub" },
      { property: "og:description", content: "Sign in to your Tholen Contractor Hub workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SignInPage,
});

function SignInPage() {
  const navigate = useNavigate();
  const [values, setValues] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  // A confirmation link that expired or was reused lands here with the reason in the address.
  const [formError, setFormError] = useState(() => linkErrorFromHash(window.location.hash));
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [resent, setResent] = useState(false);
  const [pending, setPending] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    setFormError(null);
    setUnconfirmed(false);
    setResent(false);
    const parsed = signInSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setPending(true);
    const { error } = await supabase.auth.signInWithPassword(parsed.data);
    if (error) {
      setPending(false);
      setUnconfirmed(error.code === "email_not_confirmed");
      setFormError(authErrorMessage(error));
      return;
    }
    const token = getPendingInvitation();
    if (token) await navigate({ to: "/invite/$token", params: { token }, replace: true });
    else await navigate({ to: "/", replace: true });
  };

  const resendConfirmation = async () => {
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: values.email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/auth` },
    });
    if (error) setFormError(authErrorMessage(error));
    else setResent(true);
  };

  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight text-foreground">Sign in to your workspace</h1>
      <p className="mt-1 text-sm text-muted-foreground">Enter your details to continue.</p>

      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
        {formError ? (
          <Notice tone="error">
            <p>{formError}</p>
            {unconfirmed && !resent ? (
              <button
                type="button"
                onClick={() => void resendConfirmation()}
                className="mt-1 font-medium text-primary hover:underline"
              >
                Send the confirmation email again
              </button>
            ) : null}
          </Notice>
        ) : null}
        {resent ? <Notice tone="success">Confirmation email sent. Check your inbox.</Notice> : null}
        <FormField
          id="email"
          label="Email address"
          type="email"
          autoComplete="email"
          value={values.email}
          onChange={(event) => setValues({ ...values, email: event.target.value })}
          error={errors["email"]}
        />
        <FormField
          id="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          value={values.password}
          onChange={(event) => setValues({ ...values, password: event.target.value })}
          error={errors["password"]}
          labelAction={
            <Link to="/auth/forgot-password" className="text-xs font-medium text-primary hover:underline">
              Forgot password?
            </Link>
          }
        />
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {pending ? "Signing in…" : "Sign in"}
        </Button>
      </form>

      <p className="mt-6 text-sm text-muted-foreground">
        New to Tholen Contractor Hub?{" "}
        <Link to="/auth/register" className="font-medium text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </>
  );
}
