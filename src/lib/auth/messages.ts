// Turns sign-in service errors into plain messages. Raw errors are never shown.

interface AuthErrorLike {
  code?: string | undefined;
  status?: number | undefined;
  message: string;
}

export function authErrorMessage(error: AuthErrorLike): string {
  switch (error.code) {
    case "invalid_credentials":
      return "Incorrect email or password.";
    case "email_not_confirmed":
      return "Please confirm your email address before signing in. Check your inbox for the confirmation link.";
    case "user_already_exists":
    case "email_exists":
      return "An account with this email already exists. Sign in instead.";
    case "weak_password":
      return "That password is too easy to guess. Choose a stronger one.";
    case "same_password":
      return "Choose a password that is different from your current one.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Too many attempts. Please wait a few minutes and try again.";
    case "email_address_not_authorized":
    case "email_address_invalid":
      return "We can't send email to that address. Check it and try again.";
    case "reauthentication_needed":
    case "reauthentication_not_valid":
      return "For your security, sign out, sign in again and then change your password.";
    case "session_not_found":
    case "session_expired":
    case "refresh_token_not_found":
      return "Your session has expired. Please sign in again.";
    default:
      break;
  }
  if (error.status === 429) return "Too many attempts. Please wait a few minutes and try again.";
  if (/fetch|network/i.test(error.message)) {
    return "We couldn't reach the server. Check your connection and try again.";
  }
  return "Something went wrong. Please try again.";
}

/** Message for a confirmation or reset link that came back with an error in the address. */
export function linkErrorFromHash(hash: string): string | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  if (!params.get("error") && !params.get("error_code")) return null;
  if (params.get("error_code") === "otp_expired") {
    return "That link has expired or was already used. Request a new one.";
  }
  return "That link didn't work. Request a new one.";
}
