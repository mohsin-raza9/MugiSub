'use client';

import React, { useState } from "react";
import { ArrowRight, RefreshCw, Mail, CheckCircle2, AlertCircle, UserCheck } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { registerSchema, loginSchema, forgotPasswordSchema, sanitizeInput } from "@/lib/validation";

interface LoginRegProps {
  isInfo?: boolean;
}

type AuthMode = "login" | "register" | "forgot";

export default function LoginAndRegister({ isInfo = false }: LoginRegProps) {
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
        const res = isEmail
          ? await authClient.signIn.email({
              email: cleanIdentifier,
              password,
              rememberMe,
            })
          : await authClient.signIn.username({
              username: cleanIdentifier,
              password,
              rememberMe,
            });

        if (res.error) {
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
          setError("Please resolve the highlighted errors.");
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
            setError("Username or email already in use. Please choose another.");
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

        setSuccessMsg("If an account matches that email address, a password reset link has been dispatched.");
        setMode("login");
      }
    } catch (err: any) {
      setError(err?.message || "An unexpected error occurred");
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
      setResendStatus("Verification link dispatched! Check your inbox.");
    } catch (err: any) {
      setResendStatus("Failed to resend. Please try again later.");
    } finally {
      setResendingEmail(false);
    }
  };

  const handleLogout = async () => {
    await authClient.signOut();
    router.push("/");
    router.refresh();
  };

  // Immediate pending verification modal
  if (session?.user && !session.user.emailVerified) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 font-sans p-4">
        <div className="bg-[#bdbfc3] w-full max-w-[400px] rounded-sm border border-[#999] shadow-xl p-5 flex flex-col items-center text-center">
          <Mail size={32} className="text-[#2b2f3d] mb-2" />
          <h2 className="text-[17px] font-bold text-black mb-1">Verify Your Email Address</h2>
          <p className="text-[12px] text-black mb-3">
            We sent a verification link to <strong className="text-[#a11f1f]">{session.user.email}</strong>.
            Please verify your email to unlock all features.
          </p>

          {resendStatus && (
            <div className="w-full text-emerald-900 bg-emerald-100 border border-emerald-300 p-1.5 text-[11px] font-bold mb-3">
              {resendStatus}
            </div>
          )}

          <div className="flex gap-2 w-full justify-center">
            <button
              onClick={handleResendVerification}
              disabled={resendingEmail}
              className="bg-[#2b2f3d] hover:bg-[#3d4357] text-white py-1.5 px-4 font-bold text-[12px] transition-colors border border-[#2b2f3d] flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw size={12} className={resendingEmail ? "animate-spin" : ""} />
              <span>{resendingEmail ? "Sending..." : "Resend Email"}</span>
            </button>
            <button
              onClick={() => router.push("/")}
              className="bg-transparent hover:bg-black/10 text-black py-1.5 px-4 font-bold text-[12px] transition-colors border border-black/30"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full font-sans text-[11px]">

      {/* "What is MugiSub" sub-header bar */}
      <div className="text-black py-1.5 flex items-center justify-between border-b border-[#999]">
        <h2 className="font-bold text-[15px] m-0">What is MugiSub?</h2>
        <a
          href="#"
          className="bg-[#34394d] hover:bg-[#12151f] shadow-[0_1px_2px_0_rgba(0,0,0,0.3)] text-[#ccc] text-[10px] px-2 py-0.5 border border-[#3e455c] flex items-center gap-1 transition-colors font-sans"
        >
          <span>☰ Show Post</span>
        </a>
      </div>

      {/* Main login/info panel */}
      <div className="border border-[#999] bg-[#bdbfc3] shadow-[0_1px_3px_0_rgba(0,0,0,0.4)] rounded-sm mt-1.5 flex flex-col md:flex-row p-4 gap-4 w-full">

        {/* Left column: What Is MugiSub? */}
        {isInfo && (
          <div className="w-full md:w-[55%] flex flex-col gap-2.5 pr-0 md:pr-2">
            <h2 className="font-bold text-black text-[13px] m-0">Anime Subtitle Database & Community</h2>
            <p className="text-black leading-snug m-0">
              MugiSub is a dedicated platform for high-quality anime subtitles, season trackers,
              and release synchronization.
            </p>

            <h3 className="font-bold text-black mt-1 m-0">Why create an account?</h3>
            <ul className="list-square pl-4 flex flex-col gap-1 text-black m-0">
              <li>Download verified subtitles in SRT, ASS, and VTT formats.</li>
              <li>Track airing schedules, ratings, and popular anime releases.</li>
              <li>Contribute community subtitles and subtitle sync improvements.</li>
            </ul>

            <p className="text-black leading-snug mt-1 m-0">
              Join our growing community to bookmark your favorite series and manage your collection.
            </p>
          </div>
        )}

        {/* Right column: Login / Register / Profile box */}
        <div className={isInfo ? "w-full md:w-[45%] flex flex-col" : "w-full flex flex-col"}>
          {session ? (
            /* Logged In View */
            <div className="border border-[#999] bg-[#bdbfc3] shadow-[0_1px_3px_0_rgba(0,0,0,0.4)] rounded-sm flex flex-col h-full p-3 gap-2">
              <div className="bg-[#2b2f3d] text-[#e1e5f0] font-bold uppercase tracking-wide px-2 py-1 text-[11px] mb-1 flex items-center justify-between">
                <span>Account Status</span>
                <UserCheck size={13} className="text-emerald-400" />
              </div>
              <div className="text-[12px] text-black space-y-1">
                <div>Logged in as: <strong className="text-[#a11f1f]">{session.user.name}</strong></div>
                <div>Handle: <span className="font-mono text-blue-800">@{session.user.username || "n/a"}</span></div>
                <div className="truncate">Email: {session.user.email}</div>
                <div>Role: <span className="bg-[#1f5da1] text-white text-[9px] px-1.5 py-0.5 rounded font-bold uppercase">{session.user.role || 'user'}</span></div>
              </div>
              <div className="flex gap-2 mt-3">
                <Link
                  href="/profile"
                  className="flex-1 bg-[#2b2f3d] hover:bg-[#3d4357] text-white py-1 px-3 font-bold text-center transition-colors border border-[#2b2f3d]"
                >
                  My Profile
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="bg-[#800] hover:bg-[#a00] text-white py-1 px-3 font-bold transition-colors border border-[#800]"
                >
                  Log Out
                </button>
              </div>
            </div>
          ) : (
            /* Logged Out Login/Register Form */
            <form onSubmit={handleAuth} className="border border-[#999] bg-[#bdbfc3] shadow-[0_1px_3px_0_rgba(0,0,0,0.4)] rounded-sm flex flex-col h-full">

              {/* Tab strip */}
              <div className="flex w-full border-b border-[#999999]">
                <button
                  type="button"
                  onClick={() => { setMode("login"); setError(""); setFieldErrors({}); setSuccessMsg(""); }}
                  className={`flex-1 py-1.5 text-[14px] font-bold focus:outline-none transition-colors ${
                    mode === "login" || mode === "forgot" ? "bg-[#bdbfc3] text-black" : "bg-[#800] text-[#cfd1d4] hover:bg-[#900]"
                  }`}
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => { setMode("register"); setError(""); setFieldErrors({}); setSuccessMsg(""); }}
                  className={`flex-1 py-1.5 text-[14px] font-bold focus:outline-none transition-colors ${
                    mode === "register" ? "bg-[#bdbfc3] text-black" : "bg-[#800] text-[#cfd1d4] hover:bg-[#900]"
                  }`}
                >
                  Register
                </button>
              </div>

              {/* Form Body */}
              <div className="flex flex-col p-2.5 gap-2">
                <div className="flex flex-col gap-1.5">
                  {mode === "login" && (
                    <input
                      type="text"
                      placeholder="Username or Email"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      required
                      className="w-full bg-[#E8F0FE] border border-[#34394d] px-2 py-1.5 text-[11px] text-black outline-none focus:border-black"
                    />
                  )}

                  {mode === "register" && (
                    <>
                      <div>
                        <input
                          type="text"
                          placeholder="Username (e.g. animefan99)"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          required
                          className="w-full bg-[#E8F0FE] border border-[#34394d] px-2 py-1.5 text-[11px] text-black outline-none focus:border-black"
                        />
                        {fieldErrors.username && (
                          <span className="text-[10px] text-red-700 font-bold">{fieldErrors.username}</span>
                        )}
                      </div>

                      <input
                        type="email"
                        placeholder="Email Address"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                        className="w-full bg-[#E8F0FE] border border-[#34394d] px-2 py-1.5 text-[11px] text-black outline-none focus:border-black"
                      />
                      {fieldErrors.email && (
                        <span className="text-[10px] text-red-700 font-bold">{fieldErrors.email}</span>
                      )}
                    </>
                  )}

                  {mode === "forgot" && (
                    <input
                      type="email"
                      placeholder="Enter registered email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      className="w-full bg-[#E8F0FE] border border-[#34394d] px-2 py-1.5 text-[11px] text-black outline-none focus:border-black"
                    />
                  )}

                  {mode !== "forgot" && (
                    <div>
                      <input
                        type="password"
                        placeholder="Password (min. 8 characters)"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        className="w-full bg-[#E8F0FE] border border-[#34394d] px-2 py-1.5 text-[11px] text-black outline-none focus:border-black"
                      />
                      {fieldErrors.password && (
                        <span className="text-[10px] text-red-700 font-bold">{fieldErrors.password}</span>
                      )}
                    </div>
                  )}

                  {mode === "register" && (
                    <div>
                      <input
                        type="password"
                        placeholder="Confirm Password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                        className="w-full bg-[#E8F0FE] border border-[#34394d] px-2 py-1.5 text-[11px] text-black outline-none focus:border-black"
                      />
                      {fieldErrors.confirmPassword && (
                        <span className="text-[10px] text-red-700 font-bold">{fieldErrors.confirmPassword}</span>
                      )}
                    </div>
                  )}
                </div>

                {error && (
                  <div className="text-red-700 text-[10px] font-bold bg-red-100 p-1.5 border border-red-300 flex items-start gap-1">
                    <AlertCircle size={12} className="shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}
                {successMsg && (
                  <div className="text-green-800 text-[10px] font-bold bg-green-100 p-1.5 border border-green-300 flex items-start gap-1">
                    <CheckCircle2 size={12} className="shrink-0 mt-0.5" />
                    <span>{successMsg}</span>
                  </div>
                )}

                {mode === "login" && (
                  <div className="flex items-center justify-between text-[11px] mt-0.5">
                    <label className="flex items-center gap-1 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-3.5 h-3.5 cursor-pointer accent-[#2b2f3d]"
                      />
                      <span className="text-black">Stay logged in</span>
                    </label>
                    <a
                      href="#"
                      onClick={(e) => { e.preventDefault(); setMode("forgot"); setError(""); setSuccessMsg(""); }}
                      className="text-[#1f5da1] hover:underline"
                    >
                      Forgot?
                    </a>
                  </div>
                )}

                {mode === "forgot" && (
                  <a
                    href="#"
                    onClick={(e) => { e.preventDefault(); setMode("login"); setError(""); setSuccessMsg(""); }}
                    className="text-[#1f5da1] hover:underline text-[11px]"
                  >
                    ← Back to login
                  </a>
                )}

                <div className="flex justify-center mt-1">
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-[#2b2f3d] hover:bg-[#3d4357] text-white py-1.5 px-4 flex items-center justify-center gap-1.5 transition-colors border border-[#2b2f3d] disabled:opacity-50 font-bold"
                  >
                    {loading ? (
                      <RefreshCw size={12} className="animate-spin" />
                    ) : (
                      mode !== "forgot" && <ArrowRight size={12} color="#ffffff" className="shrink-0" />
                    )}
                    <span className="text-[13px]">
                      {loading ? "Processing..." : mode === "login" ? "Login" : mode === "register" ? "Register" : "Send Reset Link"}
                    </span>
                  </button>
                </div>
              </div>

            </form>
          )}
        </div>

      </div>
    </div>
  );
}