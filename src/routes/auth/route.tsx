import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { FullPageStatus } from "@/components/common/full-page-status";
import { AuthLayout } from "@/components/layout/auth-layout";
import { supabase } from "@/integrations/supabase/client";

// Sign-in, registration and password-reset request screens. Someone already signed in
// (including a person arriving from an email confirmation link) goes straight to the app.
export const Route = createFileRoute("/auth")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    if (data.session) throw redirect({ to: "/" });
  },
  pendingComponent: () => <FullPageStatus>Loading…</FullPageStatus>,
  component: () => (
    <AuthLayout>
      <Outlet />
    </AuthLayout>
  ),
});
