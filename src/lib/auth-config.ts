export type AuthEnvironment = {
  NODE_ENV?: string;
  AUTH_REQUIRE_EMAIL_VERIFICATION?: string;
};

/** Email verification is mandatory in production and enabled by default elsewhere. */
export function isEmailVerificationRequired(env: AuthEnvironment = process.env): boolean {
  if (env.NODE_ENV === "production") return true;
  return env.AUTH_REQUIRE_EMAIL_VERIFICATION?.trim().toLowerCase() !== "false";
}
