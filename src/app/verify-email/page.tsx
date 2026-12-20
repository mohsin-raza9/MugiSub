'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { authClient } from "@/lib/auth-client";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, AlertCircle, RefreshCw, Mail } from "lucide-react";
import Link from 'next/link';

function VerifyEmailContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [status, setStatus] = useState<"verifying" | "success" | "error" | "already_verified">("verifying");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setErrorMessage("Missing verification token. Please check your email link and try again.");
      return;
    }

    authClient.verifyEmail({
      query: { token },
    })
      .then((res) => {
        if (res.error) {
          const msg = res.error.message || "";
          if (msg.toLowerCase().includes("already") || msg.toLowerCase().includes("used")) {
            setStatus("already_verified");
          } else if (msg.toLowerCase().includes("expired")) {
            setStatus("error");
            setErrorMessage("Your verification link has expired. Please request a new one from your account settings.");
          } else {
            setStatus("error");
            setErrorMessage(msg || "Email verification failed. Please request a new verification link.");
          }
        } else {
          setStatus("success");
          setTimeout(() => {
            router.push("/");
          }, 3000);
        }
      })
      .catch((err: any) => {
        setStatus("error");
        setErrorMessage(err?.message || "An unexpected error occurred during verification.");
      });
  }, [token, router]);

  return (
    <div className="min-h-screen bg-[#cfd1d4] flex items-center justify-center p-4">
      <div className="w-full max-w-[420px] bg-[#bdbfc3] rounded-md shadow-xl overflow-hidden border border-[#999]">
        <div className="bg-[#2b2f3d] text-white p-3 font-bold uppercase text-[14px] flex items-center gap-2">
          <Mail size={16} />
          <span>Email Verification</span>
        </div>

        <div className="p-6 flex flex-col items-center text-center gap-4">
          {status === "verifying" && (
            <>
              <RefreshCw size={40} className="text-blue-700 animate-spin" />
              <h2 className="text-[18px] font-bold text-black">Verifying Your Email...</h2>
              <p className="text-[13px] text-slate-700">
                Please wait while we verify your email address.
              </p>
            </>
          )}

          {status === "success" && (
            <>
              <CheckCircle2 size={40} className="text-emerald-700" />
              <h2 className="text-[18px] font-bold text-black">Email Verified!</h2>
              <p className="text-[13px] text-black">
                Your email address has been successfully verified. Welcome to MugiSub!
              </p>
              <p className="text-[12px] text-slate-600">Redirecting to home page in 3 seconds...</p>
              <Link
                href="/"
                className="bg-[#2b2f3d] hover:bg-[#3d4357] text-white py-2 px-6 font-bold text-[13px] transition-colors border border-[#2b2f3d]"
              >
                Go to Home
              </Link>
            </>
          )}

          {status === "already_verified" && (
            <>
              <CheckCircle2 size={40} className="text-blue-700" />
              <h2 className="text-[18px] font-bold text-black">Already Verified</h2>
              <p className="text-[13px] text-black">
                Your email address has already been verified. You can log in normally.
              </p>
              <Link
                href="/auth"
                className="bg-[#2b2f3d] hover:bg-[#3d4357] text-white py-2 px-6 font-bold text-[13px] transition-colors border border-[#2b2f3d]"
              >
                Go to Login
              </Link>
            </>
          )}

          {status === "error" && (
            <>
              <AlertCircle size={40} className="text-red-700" />
              <h2 className="text-[18px] font-bold text-black">Verification Failed</h2>
              <p className="text-[13px] text-black">{errorMessage}</p>
              <div className="flex gap-2">
                <Link
                  href="/"
                  className="bg-transparent hover:bg-black/10 text-black py-2 px-4 font-bold text-[12px] transition-colors border border-black/30"
                >
                  Home
                </Link>
                <Link
                  href="/auth"
                  className="bg-[#2b2f3d] hover:bg-[#3d4357] text-white py-2 px-4 font-bold text-[12px] transition-colors border border-[#2b2f3d]"
                >
                  Log In
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-[#cfd1d4] flex items-center justify-center">
        <div className="flex items-center gap-2 text-slate-700 font-semibold">
          <RefreshCw size={16} className="animate-spin" />
          Loading...
        </div>
      </div>
    }>
      <VerifyEmailContent />
    </Suspense>
  );
}
