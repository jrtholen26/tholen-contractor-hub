import { createFileRoute, Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";

import { FormField } from "@/components/common/form-field";
import { Notice } from "@/components/common/notice";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { authErrorMessage } from "@/lib/auth/messages";
import { fieldErrors, forgotPasswordSchema } from "@/lib/auth/schemas";

export const Route = createFileRoute("/auth/forgot-password")({
  head: () => ({
    meta: [
      { title: "Reset password — Tholen Contractor Hub" },
      { name: "description", content: "Request a link to reset your Tholen Contractor Hub password." },
      { property: "og:title", content: "Reset password — Tholen Contractor Hub" },
      { property: "og:description", content: "Request a link to reset your Tholen Contractor Hub password." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    setFormError(null);
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setPending(true);
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setPending(false);
    if (error) setFormError(authErrorMessage(error));
    else setSentTo(parsed.data.email);
  };

  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight text-foreground">Reset your password</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Enter your email address and we'll send you a link to choose a new password.
      </p>

      {sentTo ? (
        <Notice tone="success" className="mt-6">
          If an account exists for <span className="font-medium">{sentTo}</span>, a reset link is on its
          way. Open it on this device to choose a new password. The link expires after a short time.
        </Notice>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
          {formError ? <Notice tone="error">{formError}</Notice> : null}
          <FormField
            id="email"
            label="Email address"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={errors["email"]}
          />
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {pending ? "Sending…" : "Send reset link"}
          </Button>
        </form>
      )}

      <p className="mt-6 text-sm text-muted-foreground">
        <Link to="/auth" className="font-medium text-primary hover:underline">
          Back to sign in
        </Link>
      </p>
    </>
  );
}
