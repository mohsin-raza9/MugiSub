import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import * as React from "react";

export interface SecurityAlertEmailProps {
  userName?: string;
  actionDescription?: string;
  timeString?: string;
  companyName?: string;
}

export const SecurityAlertEmail = ({
  userName = "Valued Member",
  actionDescription = "Your account password was recently changed.",
  timeString = new Date().toUTCString(),
  companyName = "MugiSub",
}: SecurityAlertEmailProps) => {
  return (
    <Html>
      <Head />
      <Preview>Security Alert: {actionDescription}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Section style={headerSection}>
            <Text style={companyText}>{companyName}</Text>
          </Section>

          <Section style={cardSection}>
            <Heading style={heading}>Security Notification</Heading>

            <Text style={greeting}>Hello {userName},</Text>

            <Text style={paragraph}>
              This is an automated security alert for your{" "}
              <strong>{companyName}</strong> account:
            </Text>

            <div style={alertBox}>
              <Text style={alertText}>⚠️ {actionDescription}</Text>
              <Text style={timeText}>Timestamp: {timeString}</Text>
            </div>

            <Text style={paragraph}>
              All other active sessions have been automatically logged out for your safety.
            </Text>

            <Hr style={divider} />

            <Text style={supportText}>
              If you initiated this change, no further action is required. If you did not make this change, please reset your password immediately and contact platform administrators.
            </Text>
          </Section>

          <Container style={footerContainer}>
            <Text style={footerText}>
              © {new Date().getFullYear()} {companyName}. All rights reserved.
            </Text>
          </Container>
        </Container>
      </Body>
    </Html>
  );
};

export default SecurityAlertEmail;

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
};

const cardSection: React.CSSProperties = {
  backgroundColor: "#ffffff",
  border: "1px solid #d1d5db",
  borderRadius: "8px",
  padding: "40px",
  boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.05)",
};

const heading: React.CSSProperties = {
  fontSize: "20px",
  fontWeight: "700",
  textAlign: "center" as const,
  color: "#b91c1c",
  margin: "0 0 24px 0",
};

const greeting: React.CSSProperties = {
  fontSize: "16px",
  color: "#2b2f3d",
  margin: "0 0 12px 0",
};

const paragraph: React.CSSProperties = {
  fontSize: "14px",
  lineHeight: "22px",
  color: "#34394d",
  margin: "0 0 16px 0",
};

const alertBox: React.CSSProperties = {
  backgroundColor: "#fef2f2",
  border: "1px solid #fecaca",
  borderRadius: "6px",
  padding: "14px",
  marginBottom: "16px",
};

const alertText: React.CSSProperties = {
  fontSize: "14px",
  fontWeight: "600",
  color: "#991b1b",
  margin: "0 0 6px 0",
};

const timeText: React.CSSProperties = {
  fontSize: "12px",
  color: "#6b7280",
  margin: 0,
};

const divider: React.CSSProperties = {
  borderColor: "#e5e7eb",
  margin: "20px 0",
};

const supportText: React.CSSProperties = {
  fontSize: "12px",
  color: "#6b7280",
  margin: 0,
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
  margin: 0,
};
