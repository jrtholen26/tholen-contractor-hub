// Changing a password while signed in. The current password is confirmed first, on a
// separate throwaway connection so the person's own session is never replaced, and the
// change itself goes through the sign-in service with that session.
import { createClient } from "@supabase/supabase-js";

import { supabase } from "@/integrations/supabase/client";

import { authErrorMessage } from "./messages";

export type ChangePasswordResult =
  | { ok: true }
  | { ok: false; field: "currentPassword" | null; message: string };

export async function changePassword(currentPassword: string, password: string): Promise<ChangePasswordResult> {
  // Asks the sign-in service, not local storage: an expired or revoked session stops here.
  const current = await supabase.auth.getUser();
  const email = current.data.user?.email;
  if (current.error || !email) {
    return { ok: false, field: null, message: "Your session has expired. Please sign in again." };
  }

  const checker = createClient(
    String(import.meta.env["VITE_SUPABASE_URL"]),
    String(import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"]),
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: "tch-password-check",
      },
    },
  );
  const check = await checker.auth.signInWithPassword({ email, password: currentPassword });
  if (check.error) {
    return check.error.code === "invalid_credentials"
      ? { ok: false, field: "currentPassword", message: "That isn't your current password." }
      : { ok: false, field: null, message: authErrorMessage(check.error) };
  }
  // The check opened a session of its own; close just that one.
  await checker.auth.signOut({ scope: "local" });

  const updated = await supabase.auth.updateUser({ password });
  if (updated.error) return { ok: false, field: null, message: authErrorMessage(updated.error) };

  // Anyone else still signed in with the old password is signed out; this device stays in.
  await supabase.auth.signOut({ scope: "others" });
  return { ok: true };
}
