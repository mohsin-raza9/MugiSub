/** Maps provider callback codes to safe, actionable UI messages. */
export function getGoogleOAuthErrorMessage(params: URLSearchParams): string | null {
  const rawCode = params.get("error") || params.get("oauthError");
  if (!rawCode) return null;

  const code = rawCode.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (["account_not_linked", "account_not_linked_to_user", "unable_to_link_account", "linking_not_allowed", "email_not_verified"].includes(code)) {
    return "Your existing MugiSub email must be verified before you can link it with Google. Sign in with email and verify it, then try Google again.";
  }
  if (["account_already_linked_to_different_user", "linking_different_emails_not_allowed"].includes(code)) {
    return "This Google account cannot be linked to this MugiSub account. Use the Google account with the same verified email, or contact support.";
  }
  if (["access_denied", "user_cancelled", "user_canceled"].includes(code)) {
    return "Google sign-in was cancelled. You can try again or sign in with email.";
  }
  return "Google sign-in could not be completed. Please try again or sign in with email.";
}

/** Explicit Google account linking is allowed only for a verified MugiSub user. */
export function canLinkGoogleToLocalAccount(emailVerified: boolean | null | undefined): boolean {
  return emailVerified === true;
}

export function getGoogleOAuthErrorCallbackURL(destination: string): string {
  return `/auth?redirect=${encodeURIComponent(destination)}&oauthError=1`;
}
