export type AuthEnvironment = {
  NODE_ENV?: string;
  AUTH_REQUIRE_EMAIL_VERIFICATION?: string;
  BETTER_AUTH_URL?: string;
  NEXT_PUBLIC_APP_URL?: string;
  VERCEL_URL?: string;
};

/** Email verification is mandatory in production and enabled by default elsewhere. */
export function isEmailVerificationRequired(env: AuthEnvironment = process.env): boolean {
  if (env.NODE_ENV === "production") return true;
  return env.AUTH_REQUIRE_EMAIL_VERIFICATION?.trim().toLowerCase() !== "false";
}

/**
 * Resolve a usable Better Auth base URL without throwing during Next.js build
 * or module evaluation. Production validation is performed at request time.
 */
export function resolveAuthBaseURL(env: AuthEnvironment = process.env): string {
  return (
    env.BETTER_AUTH_URL?.trim() ||
    env.NEXT_PUBLIC_APP_URL?.trim() ||
    (env.VERCEL_URL ? `https://${env.VERCEL_URL}` : "http://localhost:3000")
  );
}

/**
 * Enforce the production auth origin when an auth flow actually runs.
 * Keeping this out of module scope lets Next.js collect route data without
 * requiring deployment-only runtime configuration during the build.
 */
export function assertProductionAuthURL(env: AuthEnvironment = process.env): string {
  const configuredAuthURL = env.BETTER_AUTH_URL?.trim();

  if (env.NODE_ENV !== "production") {
    return resolveAuthBaseURL(env);
  }

  if (!configuredAuthURL) {
    throw new Error("BETTER_AUTH_URL must be configured in production");
  }

  try {
    if (new URL(configuredAuthURL).protocol !== "https:") throw new Error();
  } catch {
    throw new Error("BETTER_AUTH_URL must be an HTTPS origin in production");
  }

  return configuredAuthURL;
}
