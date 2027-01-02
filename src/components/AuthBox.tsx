'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, ShieldCheck, Mail, RefreshCw, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { authClient } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import Link from 'next/link';
import { authRegisterSchema, loginSchema, forgotPasswordSchema, sanitizeInput } from "@/lib/validation";
import { getSafeAuthRedirect } from '@/lib/safe-redirect';
import { canLinkGoogleToLocalAccount, getGoogleOAuthErrorCallbackURL, getGoogleOAuthErrorMessage } from '@/lib/google-oauth';
import AuthPageLayout from '@/components/AuthPageLayout';

type AuthMode = "login" | "register" | "forgot";

const AuthBox = ({ googleOAuthAvailable = false, emailVerificationRequired = true, initialMode = 'login', initialOAuthError = '', initialGoogleLinked = false }: { googleOAuthAvailable?: boolean; emailVerificationRequired?: boolean; initialMode?: 'login' | 'register'; initialOAuthError?: string; initialGoogleLinked?: boolean }) => {
  const { data: session } = authClient.useSession();
  const router = useRouter();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [identifier, setIdentifier] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [name, setName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [pendingEmail, setPendingEmail] = useState("");
  const [rememberMe, setRememberMe] = useState(true);

  const [error, setError] = useState(initialOAuthError);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const [successMsg, setSuccessMsg] = useState(initialGoogleLinked ? 'Google is linked to your MugiSub account.' : '');
  const [resendingEmail, setResendingEmail] = useState(false);
  const [resendStatus, setResendStatus] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const resendBlockedUntil = useRef(0);

  useEffect(() => {
    if (initialOAuthError || initialGoogleLinked) {
      const url = new URL(window.location.href);
      url.searchParams.delete('oauthError');
      url.searchParams.delete('error');
      url.searchParams.delete('error_description');
      url.searchParams.delete('googleLinked');
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    }
  }, [initialOAuthError, initialGoogleLinked]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timeout = window.setTimeout(() => setResendCooldown(seconds => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(timeout);
  }, [resendCooldown]);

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
        const callbackURL = getAuthDestination();
        const authPromise = isEmail
          ? authClient.signIn.email({
              email: cleanIdentifier,
              password,
              rememberMe,
              callbackURL,
            })
          : authClient.signIn.username({
              username: cleanIdentifier,
              password,
              rememberMe,
              callbackURL,
            });

        const res = await authPromise;
        if (res.error) {
          // Keep credentials, verification, and account status indistinguishable.
          setError("Unable to sign in with those details. Check them and try again.");
        } else {
          router.push(getAuthDestination());
          router.refresh();
        }
      } else if (mode === "register") {
        const cleanEmail = sanitizeInput(email);
        const cleanName = sanitizeInput(name);
        const callbackURL = getAuthDestination();

        const regValidation = authRegisterSchema.safeParse({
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
          callbackURL,
        });

        if (res.error) {
          const errorCode = String(res.error.code || '').toUpperCase();
          const errorMessage = String(res.error.message || '').toLowerCase();
          const accountAlreadyExists = errorCode === 'USER_ALREADY_EXISTS' ||
            errorCode === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL' ||
            errorCode === 'EMAIL_ALREADY_EXISTS' ||
            errorMessage.includes('already exists') ||
            errorMessage.includes('already registered') ||
            errorMessage.includes('email already');
          setError(accountAlreadyExists
            ? "This email is already registered. Please sign in."
            : "We couldn’t create the account with those details. Please check them and try again.");
        } else {
          if (emailVerificationRequired) {
            setPendingEmail(cleanEmail);
            setResendStatus("");
            setSuccessMsg("Your verification email was accepted. Open the link in your inbox to finish creating your account.");
          } else {
            setPendingEmail("");
            router.replace(callbackURL);
            router.refresh();
          }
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

        // Always show the same generic confirmation for security and keep the
        // user on this screen so they can safely request the link again.
        setSuccessMsg("If an account matches that email address, we’ll send a reset link. Check your inbox and spam folder.");
      }
    } catch {
      setError(mode === "login"
        ? "Unable to sign in right now. Please try again."
        : mode === "register"
          ? "We couldn’t create the account right now. Please try again."
          : "We couldn’t send the password reset email right now. Please try again shortly.");
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    const address = pendingEmail || session?.user?.email;
    if (!address) return;
    if (resendingEmail || Date.now() < resendBlockedUntil.current) return;
    resendBlockedUntil.current = Date.now() + 30_000;
    setResendCooldown(30);
    setResendingEmail(true);
    setResendStatus("");
    try {
      const result = await authClient.sendVerificationEmail({
        email: address,
        callbackURL: getAuthDestination(),
      });
      if (result.error) throw new Error('Verification email request failed');
      setResendStatus("Your verification email request was accepted. Check your inbox and spam folder.");
    } catch (err: any) {
      setResendStatus("We couldn’t send the verification email. Check the email service configuration or try again shortly.");
    } finally {
      setResendingEmail(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!googleOAuthAvailable || loading) return;
    setLoading(true);
    setError("");
    try {
      const destination = getAuthDestination();
      const errorCallbackURL = getGoogleOAuthErrorCallbackURL(destination);
      const result = await authClient.signIn.social({
        provider: 'google',
        callbackURL: destination,
        newUserCallbackURL: destination,
        errorCallbackURL,
      });
      if (result.error) setError("Google sign-in could not be started. Please try email sign-in or try again.");
    } catch {
      setError("Google sign-in could not be started. Please try email sign-in or try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLink = async () => {
    if (!googleOAuthAvailable || linkingGoogle) return;
    if (!canLinkGoogleToLocalAccount(session?.user.emailVerified)) {
      setError("Verify your existing MugiSub email before linking it with Google.");
      return;
    }

    setError("");
    setLinkingGoogle(true);
    try {
      const destination = getAuthDestination();
      const result = await authClient.linkSocial({
        provider: 'google',
        callbackURL: destination,
        errorCallbackURL: getGoogleOAuthErrorCallbackURL(destination),
      });
      if (result.error) {
        const message = getGoogleOAuthErrorMessage(new URLSearchParams({ error: result.error.code || '' }));
        setError(message || "Google could not be linked. Sign in with the matching, verified email and try again.");
      }
    } catch {
      setError("Google could not be linked. Sign in with the matching, verified email and try again.");
    } finally {
      setLinkingGoogle(false);
    }
  };

  const handleLogout = async () => {
    try {
      const result = await authClient.signOut();
      if (result.error) {
        setError("Sign out could not be completed. Please try again.");
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setError("Sign out could not be completed. Please try again.");
    }
  };

  const verificationAddress = emailVerificationRequired
    ? pendingEmail || (session?.user && !session.user.emailVerified ? session.user.email : '')
    : '';
  if (verificationAddress) {
    return (
      <AuthPageLayout>
        <div className="mugi-auth-heading">
          <p className="mugi-auth-eyebrow">ONE MORE STEP</p>
          <div className="mugi-auth-icon"><Mail size={24} /></div>
          <h1>Check your inbox.</h1>
          <p>Confirm <strong>{verificationAddress}</strong> using the link in your email. You can request another link below.</p>
        </div>
        {successMsg && <div className="mugi-auth-message is-success" role="status">{successMsg}</div>}
        {resendStatus && <div className={`mugi-auth-message ${resendStatus.startsWith('Your') ? 'is-success' : 'is-error'}`} role={resendStatus.startsWith('Your') ? 'status' : 'alert'}>{resendStatus}</div>}
        <button type="button" onClick={handleResendVerification} disabled={resendingEmail || resendCooldown > 0} className="mugi-auth-primary">
          <RefreshCw size={16} className={resendingEmail ? "animate-spin" : ""} />
          <span>{resendingEmail ? "Sending…" : resendCooldown ? `Try again in ${resendCooldown}s` : "Resend verification email"}</span>
        </button>
        <button type="button" onClick={() => { if (session) void handleLogout(); setPendingEmail(""); setSuccessMsg(""); setMode("login"); }} className="mugi-auth-secondary mugi-auth-back">
          Back to sign in
        </button>
      </AuthPageLayout>
    );
  }

  return (
    <AuthPageLayout>
          <div className="mugi-auth-heading">
            <p className="mugi-auth-eyebrow">YOUR MUGISUB ACCOUNT</p>
            <h1>{session ? 'Welcome back.' : mode === 'register' ? 'Create your account.' : mode === 'forgot' ? 'Reset your password.' : 'Welcome back.'}</h1>
            <p>{session ? 'Your account is ready.' : mode === 'register' ? 'Join the subtitle discovery community.' : mode === 'forgot' ? 'We’ll help you get back into your account.' : 'Sign in to pick up where your next story begins.'}</p>
          </div>

        {session ? (
          /* Profile / Welcome View if user is already logged in */
          <div className="p-4 flex flex-col gap-3">
            {error && <div role="alert" className="mugi-auth-message is-error">{error}</div>}
            {successMsg && <div role="status" className="mugi-auth-message is-success">{successMsg}</div>}
            <div className="mugi-auth-account-summary">
              <div className="mugi-auth-account-status"><span>Signed in</span><ShieldCheck size={17} /></div>
              <dl>
                <div><dt>Name</dt><dd>{session.user.name}</dd></div>
                <div><dt>Username</dt><dd>@{session.user.username || "n/a"}</dd></div>
                <div><dt>Email</dt><dd>{session.user.email}</dd></div>
                <div><dt>Role</dt><dd><span className="mugi-auth-role">{session.user.role || 'User'}</span></dd></div>
              </dl>
            </div>
            {googleOAuthAvailable && <button type="button" onClick={() => void handleGoogleLink()} disabled={linkingGoogle || !canLinkGoogleToLocalAccount(session.user.emailVerified)} className="mugi-auth-secondary">
              {linkingGoogle ? 'Connecting Google…' : 'Link Google account'}
            </button>}
            <div className="mugi-auth-account-actions">
              <Link href="/profile" className="mugi-auth-secondary">My profile</Link>
              <button type="button" onClick={handleLogout} className="mugi-auth-secondary">Sign out</button>
            </div>
          </div>
        ) : (
          /* Authentication Form */
          <>
          {mode !== 'forgot' && <div className="mugi-auth-google-wrap">
            <button type="button" onClick={() => void handleGoogleSignIn()} disabled={!googleOAuthAvailable || loading} className="mugi-auth-google">
              <GoogleMark /> Continue with Google
            </button>
            {!googleOAuthAvailable && <p className="mugi-auth-provider-note">Google sign-in needs server configuration for GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.</p>}
            <div className="mugi-auth-or"><span>or continue with email</span></div>
          </div>}
          <form onSubmit={handleAuth} className="flex flex-col w-full">
            {/* Tab strip */}
            <div className="mugi-auth-tabs flex w-full border-b border-[#999999]">
              <button
                type="button"
                onClick={() => { setMode("login"); setError(""); setFieldErrors({}); setSuccessMsg(""); }}
                className={`flex-1 py-2 text-[14px] font-bold focus:outline-none transition-colors ${
                  mode === "login" || mode === "forgot" ? "bg-[#bdbfc3] text-black" : "bg-[#800] text-[#cfd1d4] hover:bg-[#900]"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => { setMode("register"); setError(""); setFieldErrors({}); setSuccessMsg(""); }}
                className={`flex-1 py-2 text-[14px] font-bold focus:outline-none transition-colors ${
                  mode === "register" ? "bg-[#bdbfc3] text-black" : "bg-[#800] text-[#cfd1d4] hover:bg-[#900]"
                }`}
              >
                Sign Up
              </button>
            </div>

            {/* Form Fields */}
            <div className="flex flex-col p-4 gap-2.5">
              <div className="flex flex-col gap-2">
                {mode === "login" && (
                  <div>
                    <label htmlFor="account-identifier" className="text-[11px] font-bold text-black block mb-0.5">Email or Username</label>
                    <input
                      id="account-identifier"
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
                      <label htmlFor="register-name" className="text-[11px] font-bold text-black block mb-0.5">Full Name</label>
                      <input
                        id="register-name"
                        type="text"
                        autoComplete="name"
                        placeholder="Your full name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                        className="w-full bg-[#E8F0FE] border border-[#34394d] px-2.5 py-1.5 text-[12px] text-black outline-none focus:border-black"
                      />
                      {fieldErrors.name && <span className="text-[10px] text-red-700 font-bold">{fieldErrors.name}</span>}
                    </div>

                    <div>
                      <label htmlFor="register-email" className="text-[11px] font-bold text-black block mb-0.5">Email</label>
                      <input
                        id="register-email"
                        type="email"
                        autoComplete="email"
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
                    <label htmlFor="forgot-email" className="text-[11px] font-bold text-black block mb-0.5">Account Email Address</label>
                    <input
                      id="forgot-email"
                      type="email"
                      placeholder="user@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      className="w-full bg-[#E8F0FE] border border-[#34394d] px-2.5 py-1.5 text-[12px] text-black outline-none focus:border-black"
                    />
                    <p className="mt-2 text-xs leading-5 text-[#766B7C]">Enter the email linked to your MugiSub account. We’ll send a secure one-time reset link if the account exists.</p>
                  </div>
                )}

                {mode !== "forgot" && (
                  <div>
                    <label htmlFor="account-password" className="text-[11px] font-bold text-black block mb-0.5">Password</label>
                    <div className="mugi-password-field">
                      <input
                        id="account-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        className="w-full bg-[#E8F0FE] border border-[#34394d] px-2.5 py-1.5 text-[12px] text-black outline-none focus:border-black"
                      />
                      <button type="button" className="mugi-password-toggle" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}>
                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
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
                    <label htmlFor="register-password-confirm" className="text-[11px] font-bold text-black block mb-0.5">Confirm Password</label>
                    <div className="mugi-password-field">
                      <input
                        id="register-password-confirm"
                        type={showConfirmPassword ? "text" : "password"}
                        autoComplete="new-password"
                        placeholder="••••••••"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                        className="w-full bg-[#E8F0FE] border border-[#34394d] px-2.5 py-1.5 text-[12px] text-black outline-none focus:border-black"
                      />
                      <button type="button" className="mugi-password-toggle" onClick={() => setShowConfirmPassword(value => !value)} aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'} aria-pressed={showConfirmPassword}>
                        {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                    {fieldErrors.confirmPassword && (
                      <span className="text-[10px] text-red-700 font-bold">{fieldErrors.confirmPassword}</span>
                    )}
                  </div>
                )}
              </div>

              {error && (
                <div role="alert" className="text-red-700 text-[11px] font-bold bg-red-100 p-2 border border-red-300 flex items-start gap-1.5">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
              {successMsg && (
                <div role="status" className="text-green-800 text-[11px] font-bold bg-green-100 p-2 border border-green-300 flex items-start gap-1.5">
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
                  <span>{loading ? "Processing…" : mode === "login" ? "Sign In" : mode === "register" ? "Sign Up" : "Send Reset Link"}</span>
                </button>
              </div>
            </div>
          </form>
          </>
        )}

    </AuthPageLayout>
  );
};

function GoogleMark() {
  return <svg aria-hidden="true" viewBox="0 0 48 48" width="18" height="18"><path fill="#FFC107" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15Z"/><path fill="#34A853" d="M24 44c5.6 0 10.4-1.9 13.8-5.1l-6.6-5.1c-1.8 1.2-4.2 2-7.2 2-5.5 0-10.1-3.7-11.8-8.7H5.4v5.3A20 20 0 0 0 24 44Z"/><path fill="#4A90E2" d="M12.2 27.1a12 12 0 0 1 0-6.2v-5.3H5.4a20 20 0 0 0 0 16.8l6.8-5.3Z"/><path fill="#EA4335" d="M24 12.2c3 0 5.7 1 7.8 3l5.9-5.9A19.4 19.4 0 0 0 24 4 20 20 0 0 0 5.4 15.6l6.8 5.3c1.7-5 6.3-8.7 11.8-8.7Z"/></svg>;
}

function getAuthDestination() {
  const params = new URLSearchParams(window.location.search);
  return getSafeAuthRedirect(params.get('redirect'), params.get('callbackUrl'), window.location.origin);
}

export default AuthBox;
