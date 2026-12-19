'use client';

import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, ShieldCheck, Mail, RefreshCw, KeyRound, AlertCircle } from 'lucide-react';
import { authClient } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import Link from 'next/link';
import { registerSchema, loginSchema, forgotPasswordSchema, sanitizeInput } from "@/lib/validation";

type AuthMode = "login" | "register" | "forgot";

const AuthBox = () => {
  const { data: session } = authClient.useSession();
  const router = useRouter();

  const [mode, setMode] = useState<AuthMode>("login");
  const [identifier, setIdentifier] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [name, setName] = useState("");
  const [rememberMe, setRememberMe] = useState(true);

  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [resendingEmail, setResendingEmail] = useState(false);
  const [resendStatus, setResendStatus] = useState("");

  // Helper for password strength calculation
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

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setFieldErrors({});
    setSuccessMsg("");
    setLoading(true);

    try {
      if (mode === "login") {
        const cleanIdentifier = sanitizeInput(identifier);
        const loginValidation = loginSchema.safeParse({
          identifier: cleanIdentifier,
          password,
          rememberMe,
        });

        if (!loginValidation.success) {
          setError("Please provide a valid username/email and password.");
          setLoading(false);
          return;
        }

        const isEmail = cleanIdentifier.includes("@");
        const authPromise = isEmail
          ? authClient.signIn.email({
              email: cleanIdentifier,
              password,
              rememberMe,
            })
          : authClient.signIn.username({
              username: cleanIdentifier,
              password,
              rememberMe,
            });

        const res = await authPromise;
        if (res.error) {
          // Generic error message prevents user enumeration
          setError("Invalid email, username, or password.");
        } else {
          router.push("/");
          router.refresh();
        }
      } else if (mode === "register") {
        const cleanUsername = sanitizeInput(username).toLowerCase();
        const cleanEmail = sanitizeInput(email);
        const cleanName = sanitizeInput(name) || cleanUsername;

        const regValidation = registerSchema.safeParse({
          username: cleanUsername,
          email: cleanEmail,
          password,
          confirmPassword,
          name: cleanName,
        });

        if (!regValidation.success) {
          const errors: Record<string, string> = {};
          regValidation.error.issues.forEach((issue) => {
            const field = issue.path[0];
            if (field && !errors[String(field)]) {
              errors[String(field)] = issue.message;
            }
          });
          setFieldErrors(errors);
          setError("Please resolve the highlighted validation errors.");
          setLoading(false);
          return;
        }

        const res = await authClient.signUp.email({
          email: cleanEmail,
          password,
          name: cleanName,
          username: cleanUsername,
        });

        if (res.error) {
          const errMsg = res.error.message || "";
          if (errMsg.toLowerCase().includes("username") || errMsg.toLowerCase().includes("user already exists")) {
            setError("That username or email is already registered. Please choose another or log in.");
          } else {
            setError(errMsg || "Registration failed. Please try again.");
          }
        } else {
          setSuccessMsg("Account successfully created! Welcome to MugiSub.");
          router.push("/");
          router.refresh();
        }
      } else if (mode === "forgot") {
        const cleanEmail = sanitizeInput(email);
        const forgotValidation = forgotPasswordSchema.safeParse({ email: cleanEmail });

        if (!forgotValidation.success) {
          setError(forgotValidation.error.issues[0]?.message || "Invalid email address");
          setLoading(false);
          return;
        }

        await authClient.requestPasswordReset({
          email: cleanEmail,
          redirectTo: "/reset-password",
        });

        // Always show the same generic confirmation for security
        setSuccessMsg("If an account matches that email address, a password reset link has been dispatched.");
        setMode("login");
      }
    } catch (err: any) {
      setError(err?.message || "An unexpected system error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!session?.user?.email) return;
    setResendingEmail(true);
    setResendStatus("");
    try {
      await authClient.sendVerificationEmail({
        email: session.user.email,
      });
      setResendStatus("Verification link dispatched! Please check your inbox and spam folder.");
    } catch (err: any) {
      setResendStatus("Failed to resend email. Please wait a minute and try again.");
    } finally {
      setResendingEmail(false);
    }
  };

  const handleLogout = async () => {
    await authClient.signOut();
    router.push("/");
    router.refresh();
  };

  // Pending email verification banner modal
  if (session?.user && !session.user.emailVerified) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 font-sans p-4">
        <div className="bg-[#bdbfc3] w-full max-w-[420px] rounded-sm border border-[#999] shadow-xl p-5 flex flex-col items-center text-center">
          <Mail size={32} className="text-[#2b2f3d] mb-2" />
          <h2 className="text-[18px] font-bold text-black mb-1">Verify Your Email Address</h2>
          <p className="text-[13px] text-black mb-3">
            We sent a verification link to <strong className="text-[#a11f1f]">{session.user.email}</strong>.
            Please verify your email to unlock all platform features.
          </p>

          {resendStatus && (
            <div className="w-full text-emerald-900 bg-emerald-100 border border-emerald-300 p-2 text-[11px] font-bold mb-3">
              {resendStatus}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2 w-full justify-center">
            <button
              onClick={handleResendVerification}
              disabled={resendingEmail}
              className="bg-[#2b2f3d] hover:bg-[#3d4357] text-white py-2 px-4 font-bold text-[12px] transition-colors border border-[#2b2f3d] flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw size={13} className={resendingEmail ? "animate-spin" : ""} />
              <span>{resendingEmail ? "Sending..." : "Resend Verification Email"}</span>
            </button>
            <button
              onClick={() => router.push("/")}
              className="bg-transparent hover:bg-black/10 text-black py-2 px-4 font-bold text-[12px] transition-colors border border-black/30"
            >
              Continue to Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-100 bg-[#bdbfc3] flex items-center justify-center font-sans p-4">
      <div className="w-full max-w-[400px] bg-[#bdbfc3] rounded-md shadow-lg overflow-hidden border border-[#999]">

        {session ? (
          /* Profile / Welcome View if user is already logged in */
          <div className="p-4 flex flex-col gap-3">
            <div className="bg-[#2b2f3d] text-[#e1e5f0] font-bold uppercase tracking-wide px-3 py-1.5 text-[11px] mb-1 flex items-center justify-between">
              <span>Currently Logged In</span>
              <ShieldCheck size={14} className="text-emerald-400" />
            </div>
            <div className="text-[12px] text-black space-y-1.5 px-1">
              <div>Logged in as: <strong className="text-[#a11f1f]">{session.user.name}</strong></div>
              <div>Username: <span className="font-mono text-blue-800">@{session.user.username || "n/a"}</span></div>
              <div className="truncate">Email: {session.user.email}</div>
              <div>Role: <span className="bg-[#1f5da1] text-white text-[9px] px-1.5 py-0.5 rounded font-bold uppercase">{session.user.role || 'user'}</span></div>
            </div>
            <div className="flex gap-2 mt-4">
              <Link
                href="/profile"
                className="flex-1 bg-[#2b2f3d] hover:bg-[#3d4357] text-white py-1.5 px-3 font-bold text-[12px] text-center transition-colors border border-[#2b2f3d]"
              >
                My Profile
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="bg-[#800] hover:bg-[#a00] text-white py-1.5 px-4 font-bold text-[12px] transition-colors border border-[#800]"
              >
                Log Out
              </button>
            </div>
          </div>
        ) : (
          /* Authentication Form */
          <form onSubmit={handleAuth} className="flex flex-col w-full">
            {/* Tab strip */}
            <div className="flex w-full border-b border-[#999999]">
              <button
                type="button"
                onClick={() => { setMode("login"); setError(""); setFieldErrors({}); setSuccessMsg(""); }}
                className={`flex-1 py-2 text-[14px] font-bold focus:outline-none transition-colors ${
                  mode === "login" || mode === "forgot" ? "bg-[#bdbfc3] text-black" : "bg-[#800] text-[#cfd1d4] hover:bg-[#900]"
                }`}
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => { setMode("register"); setError(""); setFieldErrors({}); setSuccessMsg(""); }}
                className={`flex-1 py-2 text-[14px] font-bold focus:outline-none transition-colors ${
                  mode === "register" ? "bg-[#bdbfc3] text-black" : "bg-[#800] text-[#cfd1d4] hover:bg-[#900]"
                }`}
              >
                Register
              </button>
            </div>

            {/* Form Fields */}
            <div className="flex flex-col p-4 gap-2.5">
              <div className="flex flex-col gap-2">
                {mode === "login" && (
                  <div>
                    <label className="text-[11px] font-bold text-black block mb-0.5">Email or Username</label>
                    <input
                      type="text"
                      placeholder="Enter email or username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      required
                      className="w-full bg-[#E8F0FE] border border-[#34394d] px-2.5 py-1.5 text-[12px] text-black outline-none focus:border-black"
                    />
                  </div>
                )}

                {mode === "register" && (
                  <>
                    <div>
                      <label className="text-[11px] font-bold text-black block mb-0.5">Username (unique handle)</label>
                      <input
                        type="text"
                        placeholder="e.g. otaku_samurai"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        required
                        className="w-full bg-[#E8F0FE] border border-[#34394d] px-2.5 py-1.5 text-[12px] text-black outline-none focus:border-black"
                      />
                      {fieldErrors.username && (
                        <span className="text-[10px] text-red-700 font-bold">{fieldErrors.username}</span>
                      )}
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-black block mb-0.5">Display Name (optional)</label>
                      <input
                        type="text"
                        placeholder="Your public name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full bg-[#E8F0FE] border border-[#34394d] px-2.5 py-1.5 text-[12px] text-black outline-none focus:border-black"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-black block mb-0.5">Email Address</label>
                      <input
                        type="email"
                        placeholder="user@example.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                        className="w-full bg-[#E8F0FE] border border-[#34394d] px-2.5 py-1.5 text-[12px] text-black outline-none focus:border-black"
                      />
                      {fieldErrors.email && (
                        <span className="text-[10px] text-red-700 font-bold">{fieldErrors.email}</span>
                      )}
                    </div>
                  </>
                )}

                {mode === "forgot" && (
                  <div>
                    <label className="text-[11px] font-bold text-black block mb-0.5">Account Email Address</label>
                    <input
                      type="email"
                      placeholder="user@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      className="w-full bg-[#E8F0FE] border border-[#34394d] px-2.5 py-1.5 text-[12px] text-black outline-none focus:border-black"
                    />
                  </div>
                )}

                {mode !== "forgot" && (
                  <div>
                    <label className="text-[11px] font-bold text-black block mb-0.5">Password</label>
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

                    {mode === "register" && password && (
                      <div className="mt-1">
                        <div className="flex gap-1 h-1.5 w-full bg-gray-300 rounded-xs overflow-hidden">
                          <div className={`h-full ${pwdStrength >= 1 ? 'bg-red-500 w-1/4' : ''}`}></div>
                          <div className={`h-full ${pwdStrength >= 3 ? 'bg-amber-500 w-1/4' : ''}`}></div>
                          <div className={`h-full ${pwdStrength >= 4 ? 'bg-blue-500 w-1/4' : ''}`}></div>
                          <div className={`h-full ${pwdStrength >= 5 ? 'bg-emerald-500 w-1/4' : ''}`}></div>
                        </div>
                        <span className="text-[9px] text-gray-700 font-medium">
                          {pwdStrength < 3 ? "Weak password" : pwdStrength < 5 ? "Moderate password" : "Strong password"}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {mode === "register" && (
                  <div>
                    <label className="text-[11px] font-bold text-black block mb-0.5">Confirm Password</label>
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
                  </div>
                )}
              </div>

              {error && (
                <div className="text-red-700 text-[11px] font-bold bg-red-100 p-2 border border-red-300 flex items-start gap-1.5">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
              {successMsg && (
                <div className="text-green-800 text-[11px] font-bold bg-green-100 p-2 border border-green-300 flex items-start gap-1.5">
                  <CheckCircle2 size={14} className="shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>
              )}

              {mode === "login" && (
                <div className="flex items-center justify-between text-[11px]">
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-3.5 h-3.5 cursor-pointer accent-[#2b2f3d]"
                    />
                    <span className="text-black font-medium">Remember me</span>
                  </label>
                  <a
                    href="#"
                    onClick={(e) => { e.preventDefault(); setMode("forgot"); setError(""); setSuccessMsg(""); }}
                    className="text-[#1f5da1] hover:underline font-semibold"
                  >
                    Forgot password?
                  </a>
                </div>
              )}

              {mode === "forgot" && (
                <a
                  href="#"
                  onClick={(e) => { e.preventDefault(); setMode("login"); setError(""); setSuccessMsg(""); }}
                  className="text-[#1f5da1] hover:underline text-[12px]"
                >
                  ← Back to login
                </a>
              )}

              <div className="flex justify-center mt-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-[#2b2f3d] hover:bg-[#3d4357] text-white py-2 px-6 flex items-center justify-center gap-2 transition-colors border border-[#2b2f3d] disabled:opacity-50 font-bold text-[13px]"
                >
                  {loading ? (
                    <RefreshCw size={14} className="animate-spin" />
                  ) : (
                    mode !== "forgot" && <ArrowRight size={14} color="#ffffff" className="shrink-0" />
                  )}
                  <span>
                    {loading ? "Processing..." : mode === "login" ? "Sign In" : mode === "register" ? "Create Account" : "Send Reset Link"}
                  </span>
                </button>
              </div>
            </div>
          </form>
        )}

      </div>
    </div>
  );
};

export default AuthBox;