import { canAccessAdmin } from "@/lib/admin-permissions";
import { getSafeInternalRedirect } from "@/lib/safe-redirect";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isAdminPage = pathname.startsWith("/admin");
  const safeDestination = getSafeInternalRedirect(`${pathname}${request.nextUrl.search}`, request.nextUrl.origin);
  const loginRedirect = () => {
    const loginUrl = new URL("/auth", request.url);
    loginUrl.searchParams.set("redirect", safeDestination);
    return NextResponse.redirect(loginUrl);
  };
  const sessionToken =
    request.cookies.get("better-auth.session_token")?.value ||
    request.cookies.get("__Secure-better-auth.session_token")?.value;

  if (!sessionToken) {
    return loginRedirect();
  }

  try {
    const sessionUrl = new URL("/api/auth/get-session", request.url);
    sessionUrl.searchParams.set("disableCookieCache", "true");
    const sessionRes = await fetch(sessionUrl, {
      headers: { cookie: request.headers.get("cookie") || "" },
      cache: "no-store",
    });
    if (!sessionRes.ok) return loginRedirect();

    const sessionData = await sessionRes.json();
    if (!sessionData?.user) return loginRedirect();
    if (sessionData.user.banned || (isAdminPage && !canAccessAdmin(sessionData.user.role))) {
      return NextResponse.redirect(new URL("/", request.url));
    }

    const response = NextResponse.next();
    response.headers.set("X-Frame-Options", "SAMEORIGIN");
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    return response;
  } catch {
    console.error("Page session verification failed");
    return NextResponse.redirect(new URL("/", request.url));
  }
}

export const config = {
  matcher: ["/admin/:path*", "/admin", "/profile/:path*", "/profile"],
};
