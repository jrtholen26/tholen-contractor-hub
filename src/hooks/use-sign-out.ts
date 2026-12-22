import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";

import { supabase } from "@/integrations/supabase/client";
import { clearActiveBusinessId } from "@/lib/auth/active-business";

/** Signs out: stops requests, drops cached business data, clears the session, leaves the app. */
export function useSignOut() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useCallback(async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    clearActiveBusinessId();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  }, [queryClient, navigate]);
}
