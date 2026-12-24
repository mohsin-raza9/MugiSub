/** Returns a same-origin path for auth continuation, or the public homepage. */
export function getSafeInternalRedirect(value: string | null | undefined, origin: string): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return '/';
  if (/[\\\u0000-\u001f\u007f]/.test(value) || /%(?:2f|5c)/i.test(value)) return '/';

  try {
    const destination = new URL(value, origin);
    if (destination.origin !== origin || destination.username || destination.password) return '/';
    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return '/';
  }
}

/** Prefer redirect, then callbackUrl, while applying the same origin checks. */
export function getSafeAuthRedirect(
  redirect: string | null | undefined,
  callbackUrl: string | null | undefined,
  origin: string,
): string {
  return getSafeInternalRedirect(redirect || callbackUrl, origin);
}
