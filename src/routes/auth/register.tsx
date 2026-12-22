import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Loader2, MailCheck } from "lucide-react";
import { useState, type FormEvent } from "react";

import { FormField } from "@/components/common/form-field";
import { Notice } from "@/components/common/notice";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { authErrorMessage } from "@/lib/auth/messages";
import { fieldErrors, registerSchema } from "@/lib/auth/schemas";

export const Route = createFileRoute("/auth/register")({
  head: () => ({
    meta: [
      { title: "Create account — Tholen Contractor Hub" },
      { name: "description", content: "Create your Tholen Contractor Hub account." },
      { property: "og:title", content: "Create account — Tholen Contractor Hub" },
      { property: "og:description", content: "Create your Tholen Contractor Hub account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RegisterPage,
});

function RegisterPage() {
  const navigate = useNavigate();
  const [values, setValues] = useState({ fullName: "", email: "", password: "", confirmPassword: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent">("idle");

  const confirmUrl = () => `${window.location.origin}/auth`;
  const set = (key: keyof typeof values) => (event: { target: { value: string } }) => {
    setValues({ ...values, [key]: event.target.value });
    setErrors(({ [key]: _cleared, ...rest }) => rest);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    setFormError(null);
    const parsed = registerSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setPending(true);
    const { data, error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: { emailRedirectTo: confirmUrl(), data: { full_name: parsed.data.fullName } },
    });
    setPending(false);
    if (error) {
      setFormError(authErrorMessage(error));
      return;
    }
    // With email confirmation on there is no session yet: the person is not signed in
    // until they open the link. Only a project without confirmation returns a session.
    if (data.session) {
      await navigate({ to: "/", replace: true });
      return;
    }
    setSentTo(parsed.data.email);
  };

  const resend = async () => {
    if (!sentTo) return;
    setFormError(null);
    setResendState("sending");
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: sentTo,
      options: { emailRedirectTo: confirmUrl() },
    });
    if (error) {
      setResendState("idle");
      setFormError(authErrorMessage(error));
    } else setResendState("sent");
  };

  if (sentTo) {
    return (
      <>
        <span className="flex size-10 items-center justify-center rounded-md border border-border bg-card">
          <MailCheck className="size-5 text-primary" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-xl font-semibold tracking-tight text-foreground">Confirm your email</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          We sent a confirmation link to <span className="font-medium text-foreground">{sentTo}</span>.
        </p>
        <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
          <li>Open the email from Tholen Contractor Hub.</li>
          <li>Select the confirmation link in it.</li>
          <li>You'll come back here signed in, ready to set up your business.</li>
        </ol>
        <p className="mt-4 text-sm text-muted-foreground">
          You can't sign in until your email is confirmed. If nothing arrives in a few minutes, check
          your spam folder. If you already have an account with this email, sign in instead.
        </p>
        {formError ? <Notice tone="error" className="mt-4">{formError}</Notice> : null}
        {resendState === "sent" ? (
          <Notice tone="success" className="mt-4">Confirmation email sent again.</Notice>
        ) : null}
        <div className="mt-6 flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void resend()} disabled={resendState !== "idle"}>
            {resendState === "sending" ? "Sending…" : "Send the email again"}
          </Button>
          <Button asChild variant="ghost">
            <Link to="/auth">Back to sign in</Link>
          </Button>
        </div>
      </>
    );
  }

  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight text-foreground">Create your account</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        You'll set up your business after confirming your email.
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
        {formError ? <Notice tone="error">{formError}</Notice> : null}
        <FormField id="fullName" label="Full name" autoComplete="name" value={values.fullName} onChange={set("fullName")} error={errors["fullName"]} />
        <FormField id="email" label="Email address" type="email" autoComplete="email" value={values.email} onChange={set("email")} error={errors["email"]} />
        <FormField id="password" label="Password" type="password" autoComplete="new-password" value={values.password} onChange={set("password")} error={errors["password"]} />
        <FormField id="confirmPassword" label="Confirm password" type="password" autoComplete="new-password" value={values.confirmPassword} onChange={set("confirmPassword")} error={errors["confirmPassword"]} />
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {pending ? "Creating account…" : "Create account"}
        </Button>
      </form>

      <p className="mt-6 text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link to="/auth" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
