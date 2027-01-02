import { Resend } from "resend";
import React from "react";
import { randomUUID } from "node:crypto";
import { VerificationEmail } from "@/emails/VerificationEmail";
import { ResetPasswordEmail } from "@/emails/ResetPasswordEmail";
import { SecurityAlertEmail } from "@/emails/SecurityAlertEmail";

const resendApiKey = process.env.RESEND_API_KEY;
const resend = resendApiKey ? new Resend(resendApiKey) : null;
const fromEmail = process.env.EMAIL_FROM || "onboarding@resend.dev";

export function getAppUrl(): string {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL.replace(/\/$/, "")}`;
  if (process.env.BETTER_AUTH_URL) return process.env.BETTER_AUTH_URL.replace(/\/$/, "");
  return "http://localhost:3000";
}

export async function sendVerificationEmail({
  email,
  userName,
  url,
}: {
  email: string;
  userName?: string;
  url: string;
}): Promise<void> {
  const appUrl = getAppUrl();
  const secureUrl =
    url.startsWith("http://localhost") && appUrl.startsWith("https")
      ? url.replace(/https?:\/\/localhost:\d+/, appUrl)
      : url;

  if (!resend) throw new Error("Verification email service is not configured");

  try {
    const { error } = await resend.emails.send({
      from: fromEmail,
      to: email,
      subject: "Verify your email address - MugiSub",
      react: React.createElement(VerificationEmail, {
        userName: userName || "Member",
        verificationUrl: secureUrl,
        companyName: "MugiSub",
        companyLogoUrl: `${appUrl}/logo-small.png`,
      }),
    });
    if (error) throw new Error("Verification email delivery failed");
  } catch {
    console.error(`Verification email delivery failed; correlation ID: ${randomUUID()}`);
    throw new Error("Verification email delivery failed");
  }
}

export async function sendPasswordResetEmail({
  email,
  userName,
  url,
}: {
  email: string;
  userName?: string;
  url: string;
}): Promise<void> {
  const appUrl = getAppUrl();
  const secureUrl =
    url.startsWith("http://localhost") && appUrl.startsWith("https")
      ? url.replace(/https?:\/\/localhost:\d+/, appUrl)
      : url;

  if (!resend) {
    const correlationId = randomUUID();
    console.error(`Password reset email service is not configured; correlation ID: ${correlationId}`);
    throw new Error("Password reset email service is not configured");
  }

  try {
    const { error } = await resend.emails.send({
      from: fromEmail,
      to: email,
      subject: "Reset your password - MugiSub",
      react: React.createElement(ResetPasswordEmail, {
        userName: userName || "Member",
        resetUrl: secureUrl,
        companyName: "MugiSub",
      }),
    });
    if (error) throw new Error("Password reset email delivery failed");
  } catch {
    const correlationId = randomUUID();
    console.error(`Password reset email delivery failed; correlation ID: ${correlationId}`);
    throw new Error("Password reset email delivery failed");
  }
}

export async function sendSecurityAlertEmail({
  email,
  userName,
  actionDescription,
}: {
  email: string;
  userName?: string;
  actionDescription: string;
}): Promise<void> {
  if (!resend) {
    console.warn(`Security alert email not sent; correlation ID: ${randomUUID()}`);
    return;
  }

  try {
    await resend.emails.send({
      from: fromEmail,
      to: email,
      subject: "Security Notification - MugiSub",
      react: React.createElement(SecurityAlertEmail, {
        userName: userName || "Member",
        actionDescription,
        timeString: new Date().toUTCString(),
        companyName: "MugiSub",
      }),
    });
  } catch {
    console.error(`Security alert email delivery failed; correlation ID: ${randomUUID()}`);
  }
}
