'use client';

import React, { useState, Suspense } from 'react';
import { authClient } from "@/lib/auth-client";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, RefreshCw, CheckCircle2, AlertCircle, KeyRound } from "lucide-react";
import { resetPasswordSchema, sanitizeInput } from "@/lib/validation";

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
        setTimeout(() => {
          router.push("/auth");
        }, 3000);
      }
    } catch (err: any) {
      setError(err?.message || "An unexpected error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div className="w-full max-w-[400px] bg-[#bdbfc3] rounded-md shadow-xl border border-[#999] p-6 text-center flex flex-col items-center gap-3">
        <CheckCircle2 size={40} className="text-emerald-700" />
        <h2 className="text-[18px] font-bold text-black">Password Reset Successful!</h2>
        <p className="text-[13px] text-black">
          Your password has been updated. All other active sessions have been logged out for your security.
        </p>
        <p className="text-[12px] text-slate-600">Redirecting to login page in 3 seconds...</p>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="w-full max-w-[400px] bg-[#bdbfc3] rounded-md shadow-xl border border-[#999] p-6 text-center flex flex-col items-center gap-3">
        <AlertCircle size={36} className="text-red-700" />
        <h2 className="text-[18px] font-bold text-black">Invalid Reset Link</h2>
        <p className="text-[13px] text-black">
          This password reset link is missing or invalid. Please request a new one.
        </p>
        <button
          onClick={() => router.push("/auth")}
          className="mt-2 bg-[#2b2f3d] hover:bg-[#3d4357] text-white py-2 px-6 font-bold text-[13px] transition-colors border border-[#2b2f3d]"
        >
          Back to Login
        </button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[400px] bg-[#bdbfc3] rounded-md shadow-xl overflow-hidden border border-[#999]">
      <div className="bg-[#2b2f3d] text-white p-3 font-bold uppercase text-[14px] flex items-center gap-2">
        <KeyRound size={16} />
        <span>Reset Your Password</span>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col p-5 gap-3">
        <p className="text-[11px] text-slate-700 font-medium leading-relaxed">
          Choose a strong new password. It must be at least 8 characters and contain uppercase, lowercase, numbers, and special characters.
        </p>

        <div className="flex flex-col gap-2.5">
          <div>
            <label className="text-[11px] font-bold text-black block mb-0.5">New Password</label>
            <input
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full bg-[#E8F0FE] border border-[#34394d] px-2.5 py-1.5 text-[12px] text-black outline-none focus:border-black"
            />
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
            <label className="text-[11px] font-bold text-black block mb-0.5">Confirm New Password</label>
            <input
              type="password"
              placeholder="••••••••"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              className="w-full bg-[#E8F0FE] border border-[#34394d] px-2.5 py-1.5 text-[12px] text-black outline-none focus:border-black"
            />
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
          <div className="text-red-700 text-[11px] font-bold bg-red-100 p-2 border border-red-300 flex items-start gap-1.5">
            <AlertCircle size={14} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex gap-2 mt-2">
          <button
            type="button"
            onClick={() => router.push("/auth")}
            className="flex-1 bg-transparent hover:bg-black/10 text-black py-2 px-3 font-bold text-[12px] transition-colors border border-black/30"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading || (!!confirmPassword && password !== confirmPassword)}
            className="flex-1 bg-[#2b2f3d] hover:bg-[#3d4357] text-white py-2 px-4 flex items-center justify-center gap-2 transition-colors border border-[#2b2f3d] disabled:opacity-50 font-bold"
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
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen bg-[#cfd1d4] flex items-center justify-center p-4">
      <Suspense fallback={
        <div className="flex items-center gap-2 text-slate-700 font-semibold">
          <RefreshCw size={16} className="animate-spin" />
          Loading...
        </div>
      }>
        <ResetPasswordForm />
      </Suspense>
    </div>
  );
}
