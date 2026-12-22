// Shared by the page gates: loads the signed-in person's memberships through the server.
import type { QueryClient } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";

import { supabase } from "@/integrations/supabase/client";
import { accessQuery } from "@/lib/data/queries";

export async function loadAccess(queryClient: QueryClient) {
  try {
    return await queryClient.fetchQuery(accessQuery);
  } catch (error) {
    // The server rejected the token (expired or revoked): drop the local session and sign in again.
    if (error instanceof Error && error.message.startsWith("Unauthorized")) {
      queryClient.clear();
      await supabase.auth.signOut({ scope: "local" });
      throw redirect({ to: "/auth" });
    }
    throw error;
  }
}
