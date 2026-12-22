import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";

import { FormField } from "@/components/common/form-field";
import { Notice } from "@/components/common/notice";
import { AuthLayout } from "@/components/layout/auth-layout";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSignOut } from "@/hooks/use-sign-out";
import { getActiveBusinessId } from "@/lib/auth/active-business";
import { loadAccess } from "@/lib/auth/gate";
import { fieldErrors, onboardingSchema } from "@/lib/auth/schemas";
import { decideAccess } from "@/lib/data/access";
import { BUSINESS_TYPES } from "@/lib/data/business-types";
import { accessQuery } from "@/lib/data/queries";
import { completeOnboarding } from "@/lib/data/repository";

export const Route = createFileRoute("/_authenticated/onboarding")({
  head: () => ({
    meta: [
      { title: "Set up your business — Tholen Contractor Hub" },
      { name: "description", content: "Tell us about your business to finish setting up Tholen Contractor Hub." },
      { property: "og:title", content: "Set up your business — Tholen Contractor Hub" },
      { property: "og:description", content: "Tell us about your business to finish setting up Tholen Contractor Hub." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  // Only for people without an active membership: anyone who has one (including after a
  // refresh or a retry that had in fact succeeded) is sent on, never asked to register twice.
  beforeLoad: async ({ context }) => {
    const access = await loadAccess(context.queryClient);
    if (decideAccess(access.memberships, getActiveBusinessId()).kind !== "onboarding") {
      throw redirect({ to: "/" });
    }
  },
  component: OnboardingPage,
});

const empty = {
  name: "",
  businessType: "",
  email: "",
  phone: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  postalCode: "",
};

function OnboardingPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const signOut = useSignOut();
  const { data: access } = useQuery(accessQuery);
  const [values, setValues] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const blocked = (access?.memberships ?? []).some((membership) => membership.status !== "active");
  // Typing in a field clears its message; everything is checked again on submit.
  const update = (key: keyof typeof empty, value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors(({ [key]: _cleared, ...rest }) => rest);
  };
  const field = (key: keyof typeof empty) => ({
    value: values[key],
    onChange: (event: { target: { value: string } }) => update(key, event.target.value),
    error: errors[key],
  });

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    setFormError(null);
    const parsed = onboardingSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setPending(true);
    try {
      // The server registers the business and makes this person its owner; it first checks
      // for an existing membership, so pressing the button again never creates a second one.
      await completeOnboarding(parsed.data);
      await queryClient.invalidateQueries();
      await navigate({ to: "/", replace: true });
    } catch (error) {
      console.error(error);
      setPending(false);
      setFormError("We couldn't finish setting up your business. Please try again.");
    }
  };

  return (
    <AuthLayout wide>
      <h1 className="text-xl font-semibold tracking-tight text-foreground">Set up your business</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        You'll be the owner of this business. You can add your team later.
      </p>
      {blocked ? (
        <Notice tone="info" className="mt-5">
          Your access to another business is pending or has been turned off. Ask its owner if you
          expected to get in; otherwise set up your own business below.
        </Notice>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
        {formError ? <Notice tone="error">{formError}</Notice> : null}
        <FormField id="name" label="Business name" autoComplete="organization" {...field("name")} />
        <div className="space-y-1.5">
          <Label htmlFor="businessType">Business type</Label>
          <Select
            value={values.businessType}
            onValueChange={(businessType) => update("businessType", businessType)}
          >
            <SelectTrigger
              id="businessType"
              className={errors["businessType"] ? "w-full border-destructive" : "w-full"}
              aria-invalid={errors["businessType"] ? true : undefined}
            >
              <SelectValue placeholder="Choose a type" />
            </SelectTrigger>
            <SelectContent>
              {BUSINESS_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {type}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors["businessType"] ? (
            <p className="text-xs text-destructive">{errors["businessType"]}</p>
          ) : null}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="email" label="Business email" type="email" autoComplete="email" {...field("email")} />
          <FormField id="phone" label="Business phone" type="tel" autoComplete="tel" {...field("phone")} />
        </div>
        <FormField id="addressLine1" label="Business address" autoComplete="address-line1" {...field("addressLine1")} />
        <FormField id="addressLine2" label="Suite or unit (optional)" autoComplete="address-line2" {...field("addressLine2")} />
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField id="city" label="City" autoComplete="address-level2" {...field("city")} />
          <FormField id="state" label="State" autoComplete="address-level1" {...field("state")} />
          <FormField id="postalCode" label="ZIP code" autoComplete="postal-code" {...field("postalCode")} />
        </div>
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {pending ? "Setting up…" : "Create business"}
        </Button>
      </form>

      <p className="mt-6 text-sm text-muted-foreground">
        Signed in as {access?.user.email ?? "your account"}.{" "}
        <button type="button" onClick={() => void signOut()} className="font-medium text-primary hover:underline">
          Sign out
        </button>
      </p>
    </AuthLayout>
  );
}
