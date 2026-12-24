import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { adminApiError, adminRead, adminUserQuery, adminUserUpdate, badAdminInput, parseAdminBody } from "@/lib/admin-api";
import { canAccessAdmin } from "@/lib/admin-permissions";
import { prisma } from "@/lib/prisma";
import { requireAdminRole } from "@/lib/server-auth";
import { sanitizeInput } from "@/lib/validation";

export async function GET(req: Request) {
  const { errorResponse } = await requireAdminRole("users");
  if (errorResponse) return errorResponse;

  const params = new URL(req.url).searchParams;
  const parsed = adminUserQuery.safeParse({
    search: params.get("search") ?? undefined,
    role: params.get("role") || undefined,
  });
  if (!parsed.success) return badAdminInput();

  const search = sanitizeInput(parsed.data.search);
  const where: Prisma.UserWhereInput = { role: parsed.data.role };
  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { username: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
    ];
  }

  try {
    const [users, totalUsers, activeUsers, bannedUsers] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          name: true,
          username: true,
          email: true,
          emailVerified: true,
          role: true,
          banned: true,
          banReason: true,
          createdAt: true,
          image: true,
          profile: { select: { avatar: true, country: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.user.count(),
      prisma.user.count({ where: { banned: false } }),
      prisma.user.count({ where: { banned: true } }),
    ]);
    return adminRead({ users, stats: { totalUsers, activeUsers, bannedUsers } });
  } catch (error) {
    return adminApiError(error, "Failed to fetch users");
  }
}

export async function PATCH(req: Request) {
  const { errorResponse, session } = await requireAdminRole("users");
  if (errorResponse) return errorResponse;

  const parsed = await parseAdminBody(req, adminUserUpdate);
  if (!parsed.success) return badAdminInput();
  const { userId, role, banned, banReason } = parsed.data;
  const actorId = session.user.id;

  if (userId === actorId && (banned === true || (role && role !== session.user.role))) {
    return NextResponse.json(
      { error: "Cannot modify your own administrative privileges or ban your own account" },
      { status: 403 },
    );
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: actorId },
        select: { role: true, banned: true },
      });
      if (!actor || actor.banned || !canAccessAdmin(actor.role, "users")) {
        return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
      }
      const targetUser = await tx.user.findUnique({
        where: { id: userId },
        select: { role: true, banned: true, banReason: true },
      });
      if (!targetUser) {
        return { error: NextResponse.json({ error: "User not found" }, { status: 404 }) };
      }

      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: {
          role,
          banned,
          banReason: banned === undefined ? undefined : banned ? sanitizeInput(banReason) || "Administrative suspension" : null,
          banExpires: banned === undefined ? undefined : null,
        },
        select: {
          id: true,
          name: true,
          username: true,
          email: true,
          role: true,
          banned: true,
          banReason: true,
        },
      });
      if (updatedUser.role !== targetUser.role) {
        await tx.auditLog.create({
          data: {
            userId: actorId,
            action: "ADMIN_ROLE_CHANGE",
            details: { targetUserId: userId, oldRole: targetUser.role, newRole: updatedUser.role },
          },
        });
      }
      if (Boolean(updatedUser.banned) !== Boolean(targetUser.banned)) {
        await tx.auditLog.create({
          data: {
            userId: actorId,
            action: updatedUser.banned ? "ADMIN_USER_BAN" : "ADMIN_USER_UNBAN",
            details: {
              targetUserId: userId,
              oldBanned: Boolean(targetUser.banned),
              newBanned: Boolean(updatedUser.banned),
              reason: updatedUser.banned ? updatedUser.banReason : targetUser.banReason,
            },
          },
        });
      }
      return { updatedUser };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (result.error) return result.error;
    const { updatedUser } = result;
    return NextResponse.json(
      { success: true, user: updatedUser },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return adminApiError(error, "Failed to update user status");
  }
}
