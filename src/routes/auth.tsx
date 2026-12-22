import { createFileRoute, Link } from "@tanstack/react-router";
import { Info } from "lucide-react";
import { useState, type FormEvent } from "react";

import { AuthLayout } from "@/components/layout/auth-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — Tholen Contractor Hub" },
      { name: "description", content: "Sign in to your Tholen Contractor Hub workspace." },
      { property: "og:title", content: "Sign in — Tholen Contractor Hub" },
      { property: "og:description", content: "Sign in to your Tholen Contractor Hub workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [attempted, setAttempted] = useState(false);
  const signingIn = mode === "sign-in";

  // Layout only: no account system is connected yet, so submitting never signs anyone in.
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAttempted(true);
  };

  return (
    <AuthLayout>
      <h1 className="text-xl font-semibold tracking-tight text-foreground">
        {signingIn ? "Sign in to your workspace" : "Create your account"}
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {signingIn
          ? "Enter your details to continue."
          : "Set up access for you and your business."}
      </p>

      <div className="mt-5 flex gap-2.5 rounded-md border border-border bg-card p-3 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <p>
          Layout preview — sign-in is not connected yet.{" "}
          <Link to="/" className="font-medium text-primary hover:underline">
            Open the demo dashboard
          </Link>
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        {signingIn ? null : (
          <div className="space-y-1.5">
            <Label htmlFor="business">Business name</Label>
            <Input id="business" name="business" autoComplete="organization" required />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete={signingIn ? "current-password" : "new-password"}
            required
          />
        </div>
        <Button type="submit" className="w-full">
          {signingIn ? "Sign in" : "Create account"}
        </Button>
        {attempted ? (
          <p role="alert" className="text-sm text-warning">
            Accounts aren't available yet, so nothing was submitted.
          </p>
        ) : null}
      </form>

      <p className="mt-6 text-sm text-muted-foreground">
        {signingIn ? "New to Tholen Contractor Hub?" : "Already have an account?"}{" "}
        <button
          type="button"
          onClick={() => {
            setMode(signingIn ? "sign-up" : "sign-in");
            setAttempted(false);
          }}
          className="font-medium text-primary hover:underline"
        >
          {signingIn ? "Create an account" : "Sign in"}
        </button>
      </p>
    </AuthLayout>
  );
}
