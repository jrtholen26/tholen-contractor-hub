import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { FullPageStatus } from "@/components/common/full-page-status";
import { supabase } from "@/integrations/supabase/client";

// Everything under this folder needs a signed-in person. The session lives in the browser,
// so the check runs there (ssr: false); the data itself is protected separately on the
// server, where every server function verifies the caller's token.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { authUser: { id: data.user.id, email: data.user.email ?? "" } };
  },
  pendingComponent: () => <FullPageStatus />,
  component: Outlet,
});
