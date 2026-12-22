import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { FullPageStatus } from "@/components/common/full-page-status";
import { AuthLayout } from "@/components/layout/auth-layout";
import { supabase } from "@/integrations/supabase/client";
import { getPendingInvitation } from "@/lib/auth/pending-invitation";

// Sign-in, registration and password-reset request screens. Someone already signed in
// (including a person arriving from an email confirmation link) goes straight to the app.
export const Route = createFileRoute("/auth")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    // Someone who signed in to answer an invitation goes back to it.
    const token = getPendingInvitation();
    if (token) throw redirect({ to: "/invite/$token", params: { token } });
    throw redirect({ to: "/" });
  },
  pendingComponent: () => <FullPageStatus>Loading…</FullPageStatus>,
  component: () => (
    <AuthLayout>
      <Outlet />
    </AuthLayout>
  ),
});
