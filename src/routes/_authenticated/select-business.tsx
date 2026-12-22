import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";

import { AuthLayout } from "@/components/layout/auth-layout";
import { useSignOut } from "@/hooks/use-sign-out";
import { setActiveBusinessId } from "@/lib/auth/active-business";
import { loadAccess } from "@/lib/auth/gate";
import { activeMemberships, roleLabels } from "@/lib/data/access";
import { accessQuery } from "@/lib/data/queries";
import { initials } from "@/lib/navigation";

export const Route = createFileRoute("/_authenticated/select-business")({
  head: () => ({
    meta: [
      { title: "Choose a business — Tholen Contractor Hub" },
      { name: "description", content: "Choose which business to open in Tholen Contractor Hub." },
      { property: "og:title", content: "Choose a business — Tholen Contractor Hub" },
      { property: "og:description", content: "Choose which business to open in Tholen Contractor Hub." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  beforeLoad: async ({ context }) => {
    const access = await loadAccess(context.queryClient);
    if (activeMemberships(access.memberships).length === 0) throw redirect({ to: "/onboarding" });
  },
  component: SelectBusinessPage,
});

function SelectBusinessPage() {
  const { data: access } = useSuspenseQuery(accessQuery);
  const navigate = useNavigate();
  const signOut = useSignOut();
  const options = activeMemberships(access.memberships);

  // The choice is only remembered here; the server still checks the membership on every request.
  const open = (businessId: string) => {
    setActiveBusinessId(businessId);
    void navigate({ to: "/" });
  };

  return (
    <AuthLayout>
      <h1 className="text-xl font-semibold tracking-tight text-foreground">Choose a business</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        You belong to more than one business. Pick the one you want to work in.
      </p>
      <ul className="mt-6 space-y-2">
        {options.map((membership) => (
          <li key={membership.businessId}>
            <button
              type="button"
              onClick={() => open(membership.businessId)}
              className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-border bg-card p-3 text-left outline-hidden transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span
                className="flex size-9 items-center justify-center rounded-md bg-secondary text-xs font-semibold text-foreground"
                aria-hidden="true"
              >
                {initials(membership.businessName ?? "?")}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-card-foreground">
                  {membership.businessName ?? "Business"}
                </span>
                <span className="block text-xs text-muted-foreground">{roleLabels[membership.role]}</span>
              </span>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-sm text-muted-foreground">
        Signed in as {access.user.email}.{" "}
        <button type="button" onClick={() => void signOut()} className="font-medium text-primary hover:underline">
          Sign out
        </button>
      </p>
    </AuthLayout>
  );
}
