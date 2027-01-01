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

function normalizeAuthOrigin(value: string): string {
  const parsed = new URL(value);
  return parsed.origin;
}

/**
 * Resolve a usable Better Auth base URL without throwing during Next.js build
 * or module evaluation. Production validation is performed at request time.
 *
 * Better Auth uses this value to construct OAuth callback URLs. Returning only
 * the origin prevents trailing slashes or accidental path segments from
 * producing a different Google redirect_uri.
 */
export function resolveAuthBaseURL(env: AuthEnvironment = process.env): string {
  const candidate =
    env.BETTER_AUTH_URL?.trim() ||
    env.NEXT_PUBLIC_APP_URL?.trim() ||
    (env.VERCEL_URL ? `https://${env.VERCEL_URL}` : "http://localhost:3000");

  try {
    return normalizeAuthOrigin(candidate);
  } catch {
    return candidate;
  }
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
    const normalized = normalizeAuthOrigin(configuredAuthURL);
    if (new URL(normalized).protocol !== "https:") throw new Error();
    return normalized;
  } catch {
    throw new Error("BETTER_AUTH_URL must be an HTTPS origin in production");
  }
}
