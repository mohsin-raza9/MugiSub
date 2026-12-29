import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma } from "@/lib/prisma";
import { admin, username } from "better-auth/plugins";
import { userAc } from "better-auth/plugins/admin/access";
import { catalogueRoles } from "@/lib/admin-permissions";
import { hashPassword, verifyPassword } from "@/lib/hash";
import { sendVerificationEmail, sendPasswordResetEmail } from "@/lib/email";
import { createAuditLog } from "@/lib/audit";
import { passwordErrorMessage, passwordRegex } from "@/lib/validation";
import { isEmailVerificationRequired } from "@/lib/auth-config";
import { canLinkGoogleToLocalAccount } from "@/lib/google-oauth";

const baseURL =
  process.env.BETTER_AUTH_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");
const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
const requireEmailVerification = isEmailVerificationRequired();

const authSecret = process.env.BETTER_AUTH_SECRET;
if (!authSecret?.trim()) {
  throw new Error("BETTER_AUTH_SECRET must be configured");
}
if (process.env.NODE_ENV === "production") {
  const configuredAuthUrl = process.env.BETTER_AUTH_URL?.trim();
  if (!configuredAuthUrl) throw new Error("BETTER_AUTH_URL must be configured in production");
  try {
    if (new URL(configuredAuthUrl).protocol !== "https:") throw new Error();
  } catch {
    throw new Error("BETTER_AUTH_URL must be an HTTPS origin in production");
  }
}

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "postgresql",
    transaction: true,
  }),

  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/link-social" && ctx.body?.provider === "google") {
        const currentSession = ctx.request
          ? await auth.api.getSession({ headers: ctx.request.headers })
          : null;
        if (currentSession && !canLinkGoogleToLocalAccount(currentSession.user.emailVerified)) {
          throw new APIError("FORBIDDEN", {
            message: "Verify your MugiSub email before linking Google.",
          });
        }
      }

      const passwordField = {
        "/sign-up/email": "password",
        "/reset-password": "newPassword",
        "/change-password": "newPassword",
        "/set-password": "newPassword",
        "/admin/create-user": "password",
        "/admin/set-user-password": "newPassword",
      }[ctx.path];
      if (!passwordField) return;

      const password = passwordField === "password" ? ctx.body?.password : ctx.body?.newPassword;
      if (ctx.path === "/admin/create-user" && password === undefined) return;
      if (typeof password !== "string" || !passwordRegex.test(password)) {
        throw new APIError("BAD_REQUEST", { message: passwordErrorMessage });
      }
    }),
  },

  baseURL,
  secret: authSecret,

  rateLimit: {
    enabled: true,
    window: 60,
    max: 30,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-in/username": { window: 60, max: 5 },
      "/sign-in/social": { window: 60, max: 10 },
      "/sign-up/email": { window: 60, max: 3 },
      "/request-password-reset": { window: 60, max: 3 },
      "/send-verification-email": { window: 60, max: 3 },
    },
  },

  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days maximum
    updateAge: 60 * 60 * 24, // 1 day
    cookieCache: {
      enabled: false,
      maxAge: 5 * 60,
    },
  },

  trustedOrigins: [baseURL],

  account: {
    accountLinking: {
      enabled: true,
      requireLocalEmailVerified: true,
      trustedProviders: ["google"],
      allowDifferentEmails: false,
    },
  },

  emailAndPassword: {
    enabled: true,
    requireEmailVerification,
    minPasswordLength: 8,
    maxPasswordLength: 100,
    revokeSessionsOnPasswordReset: true,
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

  verification: {
    storeInDatabase: true,
  },

  emailVerification: {
    sendOnSignUp: requireEmailVerification,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendVerificationEmail({
        email: user.email,
        userName: user.name || undefined,
        url,
      });
    },
  },

  ...(googleClientId && googleClientSecret
    ? { socialProviders: { google: { clientId: googleClientId, clientSecret: googleClientSecret } } }
    : {}),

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
