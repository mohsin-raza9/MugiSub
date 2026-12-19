import { Resend } from "resend";
import React from "react";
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

  if (!resend) {
    console.log("==================================================");
    console.log(`[EMAIL DISPATCH - DEV FALLBACK] To: ${email}`);
    console.log(`[ACTION: EMAIL VERIFICATION]`);
    console.log(`[LINK]: ${secureUrl}`);
    console.log("==================================================");
    return;
  }

  try {
    await resend.emails.send({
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
  } catch (error) {
    console.error("[Email Error] Failed to send verification email:", error);
    console.log(`[FALLBACK VERIFICATION LINK for ${email}]: ${secureUrl}`);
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
    console.log("==================================================");
    console.log(`[EMAIL DISPATCH - DEV FALLBACK] To: ${email}`);
    console.log(`[ACTION: PASSWORD RESET]`);
    console.log(`[LINK]: ${secureUrl}`);
    console.log("==================================================");
    return;
  }

  try {
    await resend.emails.send({
      from: fromEmail,
      to: email,
      subject: "Reset your password - MugiSub",
      react: React.createElement(ResetPasswordEmail, {
        userName: userName || "Member",
        resetUrl: secureUrl,
        companyName: "MugiSub",
      }),
    });
  } catch (error) {
    console.error("[Email Error] Failed to send password reset email:", error);
    console.log(`[FALLBACK RESET LINK for ${email}]: ${secureUrl}`);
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
    console.log("==================================================");
    console.log(`[SECURITY ALERT - DEV FALLBACK] To: ${email}`);
    console.log(`[ALERT]: ${actionDescription}`);
    console.log("==================================================");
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
  } catch (error) {
    console.error("[Email Error] Failed to send security alert email:", error);
  }
}
