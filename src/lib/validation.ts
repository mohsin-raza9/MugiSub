import { z } from "zod";

/**
 * Sanitizes a string input by removing control characters, null bytes,
 * and dangerous HTML/script injection tags, then trimming whitespace.
 */
export function sanitizeInput(input: unknown): string {
  if (typeof input !== "string") return "";
  return input
    .replace(/\0/g, "") // remove null bytes
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "") // strip scripts
    .replace(/<[^>]+>/g, "") // strip generic html tags
    .trim();
}

/**
 * Strong password criteria:
 * - At least 8 characters
 * - At least one lowercase letter
 * - At least one uppercase letter
 * - At least one digit
 * - At least one special character
 */
export const passwordRegex =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]).{8,100}$/;

export const passwordErrorMessage =
  "Password must be at least 8 characters long and contain at least one uppercase letter, one lowercase letter, one number, and one special character.";

export const registerSchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(3, "Username must be at least 3 characters")
      .max(30, "Username cannot exceed 30 characters")
      .regex(
        /^[a-zA-Z0-9_]+$/,
        "Username may only contain letters, numbers, and underscores"
      ),
    email: z
      .string()
      .trim()
      .email("Please provide a valid email address")
      .max(255, "Email is too long"),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(100, "Password cannot exceed 100 characters")
      .regex(passwordRegex, passwordErrorMessage),
    confirmPassword: z.string().min(1, "Password confirmation is required"),
    name: z.string().trim().max(100).optional(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const authRegisterSchema = z
  .object({
    name: z.string().trim().min(1, "Please enter your full name").max(100, "Name cannot exceed 100 characters"),
    email: z.string().trim().email("Please provide a valid email address").max(255, "Email is too long"),
    password: z.string().min(8, "Password must be at least 8 characters").max(100, "Password cannot exceed 100 characters").regex(passwordRegex, passwordErrorMessage),
    confirmPassword: z.string().min(1, "Password confirmation is required"),
  })
  .refine(data => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(1, "Email or username is required"),
  password: z.string().min(1, "Password is required"),
  rememberMe: z.boolean().optional().default(true),
});

export const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Please provide a valid email address"),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().min(1, "Reset token is required"),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(100, "Password cannot exceed 100 characters")
      .regex(passwordRegex, passwordErrorMessage),
    confirmPassword: z.string().min(1, "Password confirmation is required"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required"),
    newPassword: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(100, "Password cannot exceed 100 characters")
      .regex(passwordRegex, passwordErrorMessage),
    confirmNewPassword: z.string().min(1, "Please confirm your new password"),
    revokeOtherSessions: z.boolean().optional().default(true),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    message: "New passwords do not match",
    path: ["confirmNewPassword"],
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: "New password must be different from current password",
    path: ["newPassword"],
  });

export const profileUpdateSchema = z.object({
  displayName: z.string().trim().max(50, "Display name cannot exceed 50 characters").optional().nullable(),
  bio: z.string().trim().max(500, "Bio cannot exceed 500 characters").optional().nullable(),
  avatar: z.string().trim().url("Avatar must be a valid URL").optional().nullable().or(z.literal("")),
  country: z.string().trim().max(50).optional().nullable(),
  language: z.string().trim().max(10).optional().nullable(),
  timezone: z.string().trim().max(50).optional().nullable(),
  socialLinks: z
    .object({
      twitter: z.string().trim().optional(),
      discord: z.string().trim().optional(),
      github: z.string().trim().optional(),
      website: z.string().trim().optional(),
    })
    .optional()
    .nullable(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
