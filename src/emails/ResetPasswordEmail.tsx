import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
  Button,
} from "@react-email/components";
import * as React from "react";

export interface ResetPasswordEmailProps {
  userName?: string;
  resetUrl?: string;
  companyName?: string;
}

export const ResetPasswordEmail = ({
  userName = "Valued Member",
  resetUrl = "https://example.com/reset-password?token=example_token_123",
  companyName = "MugiSub",
}: ResetPasswordEmailProps) => {
  return (
    <Html>
      <Head />
      <Preview>Reset your password for {companyName}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Section style={headerSection}>
            <Text style={companyText}>{companyName}</Text>
          </Section>

          <Section style={cardSection}>
            <Heading style={heading}>Reset Your Password</Heading>

            <Text style={greeting}>Hello {userName},</Text>

            <Text style={paragraph}>
              We received a request to reset your password for your{" "}
              <strong>{companyName}</strong> account. Click the button below to choose a new password:
            </Text>

            <Section style={buttonContainer}>
              <Button style={button} href={resetUrl}>
                Reset Password
              </Button>
            </Section>

            <Text style={expiryText}>
              ⏰ This link will expire in <strong>15 minutes</strong> for your security.
            </Text>

            <Hr style={divider} />

            <Section style={fallbackSection}>
              <Text style={fallbackText}>
                If the button above does not work, copy and paste this link into your browser:
              </Text>
              <div style={fallbackBox}>
                <Link href={resetUrl} style={fallbackLink}>
                  {resetUrl}
                </Link>
              </div>
            </Section>

            <Text style={supportText}>
              If you did not request a password reset, please ignore this email or contact support if you suspect unauthorized access.
            </Text>
          </Section>

          <Container style={footerContainer}>
            <Text style={footerText}>
              © {new Date().getFullYear()} {companyName}. All rights reserved.
            </Text>
            <Text style={footerSubtext}>
              Sent to protect your account security.
            </Text>
          </Container>
        </Container>
      </Body>
    </Html>
  );
};

export default ResetPasswordEmail;

const main: React.CSSProperties = {
  backgroundColor: "#eceef1",
  fontFamily:
    '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  margin: "0 auto",
  padding: "48px 16px",
};

const container: React.CSSProperties = {
  maxWidth: "520px",
  margin: "0 auto",
};

const headerSection: React.CSSProperties = {
  textAlign: "center" as const,
  marginBottom: "24px",
};

const companyText: React.CSSProperties = {
  fontSize: "24px",
  fontWeight: "800",
  color: "#34394d",
  margin: "0 auto",
  letterSpacing: "-0.5px",
};

const cardSection: React.CSSProperties = {
  backgroundColor: "#ffffff",
  border: "1px solid #d1d5db",
  borderRadius: "8px",
  padding: "40px",
  boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.05)",
};

const heading: React.CSSProperties = {
  fontSize: "22px",
  fontWeight: "700",
  textAlign: "center" as const,
  color: "#2b2f3d",
  margin: "0 0 24px 0",
};

const greeting: React.CSSProperties = {
  fontSize: "16px",
  color: "#2b2f3d",
  margin: "0 0 12px 0",
};

const paragraph: React.CSSProperties = {
  fontSize: "15px",
  lineHeight: "24px",
  color: "#34394d",
  margin: "0 0 24px 0",
};

const buttonContainer: React.CSSProperties = {
  textAlign: "center" as const,
  margin: "32px 0 24px 0",
};

const button: React.CSSProperties = {
  backgroundColor: "#8b0000",
  borderRadius: "6px",
  color: "#ffffff",
  fontSize: "15px",
  fontWeight: "700",
  textDecoration: "none",
  textAlign: "center" as const,
  display: "inline-block",
  padding: "14px 30px",
  lineHeight: "100%",
};

const expiryText: React.CSSProperties = {
  fontSize: "13px",
  color: "#6b7280",
  textAlign: "center" as const,
  margin: "0 0 24px 0",
};

const divider: React.CSSProperties = {
  borderColor: "#e5e7eb",
  margin: "24px 0",
};

const fallbackSection: React.CSSProperties = {
  marginBottom: "24px",
};

const fallbackText: React.CSSProperties = {
  fontSize: "12px",
  color: "#6b7280",
  lineHeight: "18px",
  margin: "0 0 8px 0",
};

const fallbackBox: React.CSSProperties = {
  backgroundColor: "#f3f4f6",
  border: "1px solid #e5e7eb",
  borderRadius: "6px",
  padding: "12px",
  wordBreak: "break-all" as const,
};

const fallbackLink: React.CSSProperties = {
  fontSize: "12px",
  color: "#a11f1f",
  textDecoration: "none",
};

const supportText: React.CSSProperties = {
  fontSize: "13px",
  color: "#9ca3af",
  textAlign: "center" as const,
  margin: "24px 0 0 0",
};

const footerContainer: React.CSSProperties = {
  maxWidth: "520px",
  margin: "0 auto",
  textAlign: "center" as const,
  padding: "24px 0 0 0",
};

const footerText: React.CSSProperties = {
  fontSize: "12px",
  color: "#6b7280",
  margin: "0 0 4px 0",
};

const footerSubtext: React.CSSProperties = {
  fontSize: "11px",
  color: "#9ca3af",
  margin: "0 0 12px 0",
};
