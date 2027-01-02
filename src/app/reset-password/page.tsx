'use client';

import React, { useState, Suspense } from 'react';
import { authClient } from "@/lib/auth-client";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, RefreshCw, CheckCircle2, AlertCircle, Eye, EyeOff } from "lucide-react";
import { resetPasswordSchema, sanitizeInput } from "@/lib/validation";
import Link from 'next/link';

function ResetCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="mugi-reset-page">
      <main className="mugi-reset-card">
        <Link className="mugi-reset-brand" href="/" aria-label="MugiSub home">
          <img src="/logo-small.svg" alt="MugiSub" width="500" height="70" />
        </Link>
        {children}
      </main>
    </div>
  );
}

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const getPasswordStrength = (pwd: string) => {
    let score = 0;
    if (pwd.length >= 8) score++;
    if (/[A-Z]/.test(pwd)) score++;
    if (/[a-z]/.test(pwd)) score++;
    if (/\d/.test(pwd)) score++;
    if (/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(pwd)) score++;
    return score;
  };
  const pwdStrength = getPasswordStrength(password);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setFieldErrors({});

    if (!token) {
      setError("Invalid or missing reset token. Please request a new password reset link.");
      return;
    }

    const validation = resetPasswordSchema.safeParse({
      token,
      password,
      confirmPassword,
    });

    if (!validation.success) {
      const errors: Record<string, string> = {};
      validation.error.issues.forEach((issue) => {
        const field = issue.path[0];
        if (field && !errors[String(field)]) {
          errors[String(field)] = issue.message;
        }
      });
      setFieldErrors(errors);
      setError("Please resolve the highlighted errors before continuing.");
      return;
    }

    setLoading(true);

    try {
      const res = await authClient.resetPassword({
        newPassword: password,
        token,
      });

      if (res.error) {
        const msg = res.error.message || "";
        if (msg.toLowerCase().includes("expired") || msg.toLowerCase().includes("invalid")) {
          setError("This reset link has expired or already been used. Please request a new password reset.");
        } else {
          setError(msg || "Failed to reset password. Please try again.");
        }
      } else {
        setSuccess(true);
      }
    } catch (err: any) {
      setError(err?.message || "An unexpected error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <ResetCard>
        <div className="mugi-auth-result">
        <CheckCircle2 size={36} className="mugi-auth-status-icon is-success" />
        <h1>Password reset complete</h1>
        <p>
          Your password has been updated. All other active sessions have been logged out for your security.
        </p>
        <Link href="/auth" className="mugi-auth-primary">Return to sign in</Link>
        </div>
      </ResetCard>
    );
  }

  if (!token) {
    return (
      <ResetCard>
        <div className="mugi-auth-result">
        <AlertCircle size={36} className="mugi-auth-status-icon is-error" />
        <h1>Reset link unavailable</h1>
        <p>
          This password reset link is missing or invalid. Please request a new one.
        </p>
        <Link href="/auth" className="mugi-auth-primary">Back to sign in</Link>
        </div>
      </ResetCard>
    );
  }

  return (
    <ResetCard>
    <div className="mugi-auth-reset-form-wrap">
      <div className="mugi-auth-heading">
        <p className="mugi-auth-eyebrow">ACCOUNT SECURITY</p>
        <h1>Choose a new password.</h1>
        <p>Use a strong password you haven’t used before.</p>
      </div>

      <form onSubmit={handleSubmit} className="mugi-auth-form flex flex-col gap-3">
        <p className="mugi-auth-help">
          Choose a strong new password. It must be at least 8 characters and contain uppercase, lowercase, numbers, and special characters.
        </p>

        <div className="flex flex-col gap-2.5">
          <div>
            <label htmlFor="reset-password" className="text-[11px] font-bold text-black block mb-0.5">New Password</label>
            <div className="mugi-password-field">
              <input
                id="reset-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full bg-[#E8F0FE] border border-[#34394d] px-2.5 py-1.5 text-[12px] text-black outline-none focus:border-black"
              />
              <button type="button" className="mugi-password-toggle" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide new password' : 'Show new password'} aria-pressed={showPassword}>
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {fieldErrors.password && (
              <span className="text-[10px] text-red-700 font-bold">{fieldErrors.password}</span>
            )}

            {password && (
              <div className="mt-1">
                <div className="flex gap-0.5 h-1.5 w-full bg-gray-200 rounded-xs overflow-hidden">
                  <div className={`h-full w-1/4 ${pwdStrength >= 1 ? 'bg-red-500' : ''} transition-all`}></div>
                  <div className={`h-full w-1/4 ${pwdStrength >= 3 ? 'bg-amber-500' : ''} transition-all`}></div>
                  <div className={`h-full w-1/4 ${pwdStrength >= 4 ? 'bg-blue-500' : ''} transition-all`}></div>
                  <div className={`h-full w-1/4 ${pwdStrength >= 5 ? 'bg-emerald-500' : ''} transition-all`}></div>
                </div>
                <span className="text-[9px] text-gray-600 font-medium">
                  {pwdStrength < 3 ? "Weak — add uppercase, numbers, and symbols" : pwdStrength < 5 ? "Moderate — add more complexity" : "Strong password ✓"}
                </span>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="reset-password-confirm" className="text-[11px] font-bold text-black block mb-0.5">Confirm New Password</label>
            <div className="mugi-password-field">
              <input
                id="reset-password-confirm"
                type={showConfirmPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="••••••••"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                className="w-full bg-[#E8F0FE] border border-[#34394d] px-2.5 py-1.5 text-[12px] text-black outline-none focus:border-black"
              />
              <button type="button" className="mugi-password-toggle" onClick={() => setShowConfirmPassword(value => !value)} aria-label={showConfirmPassword ? 'Hide confirmation password' : 'Show confirmation password'} aria-pressed={showConfirmPassword}>
                {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {fieldErrors.confirmPassword && (
              <span className="text-[10px] text-red-700 font-bold">{fieldErrors.confirmPassword}</span>
            )}
            {confirmPassword && password !== confirmPassword && (
              <span className="text-[10px] text-red-700 font-bold">Passwords do not match</span>
            )}
            {confirmPassword && password === confirmPassword && (
              <span className="text-[10px] text-emerald-700 font-bold flex items-center gap-1">
                <CheckCircle2 size={10} /> Passwords match
              </span>
            )}
          </div>
        </div>

        {error && (
          <div role="alert" className="text-red-700 text-[11px] font-bold bg-red-100 p-2 border border-red-300 flex items-start gap-1.5">
            <AlertCircle size={14} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex gap-2 mt-2">
          <button
            type="button"
            onClick={() => router.push("/auth")}
            className="mugi-auth-secondary flex-1"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading || (!!confirmPassword && password !== confirmPassword)}
            className="mugi-auth-primary flex-1"
          >
            {loading ? (
              <RefreshCw size={14} className="animate-spin" />
            ) : (
              <ArrowRight size={14} color="#ffffff" className="shrink-0" />
            )}
            <span className="text-[13px]">{loading ? "Resetting..." : "Reset Password"}</span>
          </button>
        </div>
      </form>
    </div>
    </ResetCard>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={
      <ResetCard>
        <div className="mugi-auth-result">
          <RefreshCw size={16} className="animate-spin" />
          Loading reset form…
        </div>
      </ResetCard>
    }>
      <ResetPasswordForm />
    </Suspense>
  );
}
