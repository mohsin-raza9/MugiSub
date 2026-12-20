import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma } from "@/lib/prisma";
import { admin, username } from "better-auth/plugins";
import { userAc } from "better-auth/plugins/admin/access";
import { catalogueRoles } from "@/lib/admin-permissions";
import { hashPassword, verifyPassword } from "@/lib/hash";
import { sendVerificationEmail, sendPasswordResetEmail } from "@/lib/email";
import { createAuditLog } from "@/lib/audit";

const baseURL =
  process.env.BETTER_AUTH_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");

const authSecret = process.env.BETTER_AUTH_SECRET;
if (!authSecret?.trim()) {
  throw new Error("BETTER_AUTH_SECRET must be configured");
}

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),

  baseURL,
  secret: authSecret,

  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
  },

  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days maximum
    updateAge: 60 * 60 * 24, // 1 day
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60,
    },
  },

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    password: {
      hash: hashPassword,
      verify: verifyPassword,
    },
    sendResetPassword: async ({ user, url }) => {
      await sendPasswordResetEmail({
        email: user.email,
        userName: user.name || undefined,
        url,
      });
      await createAuditLog({
        userId: user.id,
        action: "AUTH_PASSWORD_RESET_REQUEST",
        details: { email: user.email },
      });
    },
  },

  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendVerificationEmail({
        email: user.email,
        userName: user.name || undefined,
        url,
      });
    },
  },

  plugins: [
    username({
      minUsernameLength: 3,
      maxUsernameLength: 30,
    }),
    admin({
      defaultRole: "User",
      adminRoles: [...catalogueRoles],
      // Privileged account operations are handled by the application's SuperAdmin API.
      roles: {
        User: userAc,
        Developer: userAc,
        SEO: userAc,
        SuperAdmin: userAc,
      },
    }),
  ],

  user: {
    additionalFields: {
      signature: {
        type: "string",
        required: false,
        input: true,
      },
    },
  },

  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          try {
            if (process.env.DATABASE_URL) {
              await prisma.profile.upsert({
                where: { userId: user.id },
                update: {},
                create: {
                  userId: user.id,
                  displayName: user.name || (user as any).username || "Member",
                  language: "en",
                  timezone: "UTC",
                },
              });
            }
            await createAuditLog({
              userId: user.id,
              action: "AUTH_REGISTER",
              details: { email: user.email, username: (user as any).username },
            });
          } catch (error) {
            console.error("[Auth Hook Error] User creation post-hook failed:", error);
          }
        },
      },
    },
    session: {
      create: {
        after: async (session) => {
          try {
            await createAuditLog({
              userId: session.userId,
              action: "AUTH_LOGIN_SUCCESS",
              ipAddress: session.ipAddress,
              userAgent: session.userAgent,
            });
          } catch (error) {
            console.error("[Auth Hook Error] Session creation post-hook failed:", error);
          }
        },
      },
      delete: {
        after: async (session) => {
          try {
            await createAuditLog({
              userId: session.userId,
              action: "AUTH_LOGOUT",
              ipAddress: session.ipAddress,
              userAgent: session.userAgent,
            });
          } catch (error) {
            console.error("[Auth Hook Error] Session deletion post-hook failed:", error);
          }
        },
      },
    },
  },
});