import { canAccessAdmin, type AdminScope } from "@/lib/admin-permissions";
import { assertProductionAuthURL } from "@/lib/auth-config";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { NextResponse } from "next/server";

export async function getCurrentSession() {
  assertProductionAuthURL();
  return auth.api.getSession({
    headers: await headers(),
    query: { disableCookieCache: true },
  });
}

export async function requireAuth() {
  try {
    const session = await getCurrentSession();
    if (!session?.user) {
      return {
        errorResponse: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
        session: null,
      };
    }

    if (session.user.banned) {
      return {
        errorResponse: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
        session: null,
      };
    }

    return { errorResponse: null, session };
  } catch {
    console.error("Admin session verification failed");
    return {
      errorResponse: NextResponse.json({ error: "Session verification unavailable" }, { status: 503 }),
      session: null,
    };
  }
}

export async function requireAdminRole(scope: AdminScope = "catalogue") {
  const { errorResponse, session } = await requireAuth();
  if (errorResponse) return { errorResponse, session: null };

  if (!canAccessAdmin(session.user.role, scope) || session.session.impersonatedBy) {
    return {
      errorResponse: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
      session: null,
    };
  }

  return { errorResponse: null, session };
}
