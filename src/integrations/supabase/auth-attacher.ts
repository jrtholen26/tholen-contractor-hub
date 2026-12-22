// Sends the signed-in person's access token with every server function call, so the
// server acts as that person (see requireSupabaseAuth). getSession() refreshes an expired
// token first; reading it here is fine because the server verifies the token itself.
import { createMiddleware } from "@tanstack/react-start";

import { supabase } from "./client";

export const attachSupabaseAuth = createMiddleware({ type: "function" }).client(async ({ next }) => {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return next(token ? { headers: { Authorization: `Bearer ${token}` } } : {});
});
