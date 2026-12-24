import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/email.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
}).outputText;

function loadMailer({ apiKey = 'local-test-key', providerResult = { data: { id: 'test-message' }, error: null } } = {}) {
  const sent = [];
  class MockResend {
    constructor() {
      this.emails = { send: async message => { sent.push(message); return providerResult; } };
    }
  }
  const imports = {
    resend: { Resend: MockResend },
    react: { default: { createElement: () => ({}) } },
    'node:crypto': { randomUUID: () => 'test-correlation-id' },
    '@/emails/VerificationEmail': { VerificationEmail: () => null },
    '@/emails/ResetPasswordEmail': { ResetPasswordEmail: () => null },
    '@/emails/SecurityAlertEmail': { SecurityAlertEmail: () => null },
  };
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', 'process', 'console', code)(
    name => imports[name] ?? assert.fail(`Unexpected import: ${name}`),
    mod,
    mod.exports,
    { env: { RESEND_API_KEY: apiKey, EMAIL_FROM: 'test@example.invalid', NEXT_PUBLIC_APP_URL: 'http://localhost:3000' } },
    { error: () => {}, warn: () => {} },
  );
  return { sendVerificationEmail: mod.exports.sendVerificationEmail, sent };
}

test('verification email passes the account email to the provider and accepts success', async () => {
  const mailer = loadMailer();
  await mailer.sendVerificationEmail({ email: 'member@example.invalid', url: 'http://localhost:3000/verify-email?token=test' });
  assert.equal(mailer.sent.length, 1);
  assert.equal(mailer.sent[0].to, 'member@example.invalid');
});

test('verification email provider failure is surfaced to the caller', async () => {
  const mailer = loadMailer({ providerResult: { data: null, error: { message: 'provider failure' } } });
  await assert.rejects(
    mailer.sendVerificationEmail({ email: 'member@example.invalid', url: 'http://localhost:3000/verify-email?token=test' }),
    /Verification email delivery failed/,
  );
});

test('missing provider configuration rejects instead of reporting success', async () => {
  const mailer = loadMailer({ apiKey: '' });
  await assert.rejects(
    mailer.sendVerificationEmail({ email: 'member@example.invalid', url: 'http://localhost:3000/verify-email?token=test' }),
    /Verification email service is not configured/,
  );
  assert.equal(mailer.sent.length, 0);
});
