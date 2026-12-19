import { prisma } from "@/lib/prisma";

export type AuditAction =
  | "AUTH_REGISTER"
  | "AUTH_LOGIN_SUCCESS"
  | "AUTH_LOGIN_FAILURE"
  | "AUTH_LOGOUT"
  | "AUTH_PASSWORD_RESET_REQUEST"
  | "AUTH_PASSWORD_RESET_SUCCESS"
  | "AUTH_PASSWORD_CHANGE"
  | "AUTH_EMAIL_VERIFIED"
  | "AUTH_PROFILE_UPDATE"
  | "ADMIN_ROLE_CHANGE"
  | "ADMIN_USER_BAN"
  | "ADMIN_USER_UNBAN";

interface CreateAuditLogParams {
  userId?: string | null;
  action: AuditAction;
  ipAddress?: string | null;
  userAgent?: string | null;
  details?: Record<string, unknown> | null;
}

export async function createAuditLog({
  userId,
  action,
  ipAddress,
  userAgent,
  details,
}: CreateAuditLogParams): Promise<void> {
  try {
    if (!process.env.DATABASE_URL) return;

    await prisma.auditLog.create({
      data: {
        userId: userId || null,
        action,
        ipAddress: ipAddress || null,
        userAgent: userAgent || null,
        details: (details as any) || undefined,
      },
    });
  } catch (error) {
    // Audit log failures should not crash the primary authentication flow
    console.error(`[AuditLog Error] Failed to log action ${action}:`, error);
  }
}
