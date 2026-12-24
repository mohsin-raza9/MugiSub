'use client';

import React, { useEffect, useRef, useState, Suspense } from 'react';
import { authClient } from "@/lib/auth-client";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, AlertCircle, RefreshCw, ArrowRight } from "lucide-react";
import Link from 'next/link';
import AuthPageLayout from '@/components/AuthPageLayout';
import { getSafeInternalRedirect } from '@/lib/safe-redirect';

function VerifyEmailContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const callbackURL = getSafeInternalRedirect(searchParams.get("callbackURL"), typeof window === 'undefined' ? 'http://localhost:3000' : window.location.origin);

  const [status, setStatus] = useState<"verifying" | "success" | "error" | "already_verified">(token ? "verifying" : "error");
  const [errorMessage, setErrorMessage] = useState(token ? "" : "Missing verification token. Please check your email link and try again.");
  const verificationStarted = useRef(false);

  useEffect(() => {
    if (verificationStarted.current) return;
    verificationStarted.current = true;
    if (!token) return;

    authClient.verifyEmail({
      query: { token },
    })
      .then((res) => {
        if (res.error) {
          const msg = res.error.message || "";
          const code = res.error.code || "";
          if (code.includes("ALREADY_VERIFIED") || msg.toLowerCase().includes("already") || msg.toLowerCase().includes("used")) {
            setStatus("already_verified");
          } else if (code.includes("TOKEN_EXPIRED") || msg.toLowerCase().includes("expired")) {
            setStatus("error");
            setErrorMessage("Your verification link has expired. Please request a new one from your account settings.");
          } else {
            setStatus("error");
            setErrorMessage(msg || "Email verification failed. Please request a new verification link.");
          }
        } else {
          setStatus("success");
          router.replace(callbackURL);
          router.refresh();
        }
      })
      .catch((err: any) => {
        setStatus("error");
        setErrorMessage(err?.message || "An unexpected error occurred during verification.");
      });
  }, [token, callbackURL, router]);

  return (
    <AuthPageLayout>
        <div className="mugi-auth-heading">
          <p className="mugi-auth-eyebrow">ACCOUNT SECURITY</p>
          <h1>Email verification</h1>
        </div>
        <div className="mugi-auth-result">
          {status === "verifying" && (
            <>
              <RefreshCw size={36} className="mugi-auth-status-icon animate-spin" />
              <h2>Verifying your email…</h2>
              <p>
                Please wait while we verify your email address.
              </p>
            </>
          )}

          {status === "success" && (
            <>
              <CheckCircle2 size={36} className="mugi-auth-status-icon is-success" />
              <h2>Email verified</h2>
              <p>
                Your email address has been confirmed. Your session is being established.
              </p>
              <Link
                href={callbackURL}
                className="mugi-auth-primary"
              >
                Continue <ArrowRight size={16} />
              </Link>
            </>
          )}

          {status === "already_verified" && (
            <>
              <CheckCircle2 size={36} className="mugi-auth-status-icon is-success" />
              <h2>Email already verified</h2>
              <p>You can continue to the requested page or sign in again.</p>
              <Link
                href={callbackURL}
                className="mugi-auth-primary"
              >
                Continue <ArrowRight size={16} />
              </Link>
            </>
          )}

          {status === "error" && (
            <>
              <AlertCircle size={36} className="mugi-auth-status-icon is-error" />
              <h2>Verification link unavailable</h2>
              <p>{errorMessage}</p>
              <div className="mugi-auth-actions">
                <Link
                  href={`/auth?redirect=${encodeURIComponent(callbackURL)}`}
                  className="mugi-auth-primary"
                >
                  Sign in or request a new link
                </Link>
              </div>
            </>
          )}
        </div>
    </AuthPageLayout>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={
      <AuthPageLayout>
        <div className="mugi-auth-result">
          <RefreshCw size={16} className="animate-spin" />
          Loading verification…
        </div>
      </AuthPageLayout>
    }>
      <VerifyEmailContent />
    </Suspense>
  );
}
