import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { Prisma } from '@prisma/client';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { admin, username } from 'better-auth/plugins';
import { userAc } from 'better-auth/plugins/admin/access';
import ts from 'typescript';

const policyModule = { exports: {} };
const policyCode = ts.transpileModule(readFileSync(new URL('../src/lib/auth-config.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
}).outputText;
new Function('module', 'exports', policyCode)(policyModule, policyModule.exports);

test('configured Better Auth accepts the generated Prisma Account model without disabling schema validation', async () => {
  const env = { NODE_ENV: 'test', BETTER_AUTH_URL: 'http://localhost:3010', BETTER_AUTH_SECRET: 'local-test-only-Account-schema-00000000000000000000000000' };
  const prisma = { _runtimeDataModel: { models: Object.fromEntries(Prisma.dmmf.datamodel.models.map(model => [model.name, model])) } };
  const unused = () => assert.fail('No database, password, email, or audit operation should run');
  const imports = {
    'better-auth': { betterAuth }, 'better-auth/api': await import('better-auth/api'),
    'better-auth/adapters/prisma': { prismaAdapter }, '@/lib/prisma': { prisma },
    'better-auth/plugins': { admin, username }, 'better-auth/plugins/admin/access': { userAc },
    '@/lib/admin-permissions': { catalogueRoles: ['Developer', 'SuperAdmin'] },
    '@/lib/hash': { hashPassword: unused, verifyPassword: unused },
    '@/lib/email': { sendVerificationEmail: unused, sendPasswordResetEmail: unused },
    '@/lib/audit': { createAuditLog: unused },
    '@/lib/validation': { passwordErrorMessage: 'Invalid password', passwordRegex: /.+/ },
    '@/lib/auth-config': { isEmailVerificationRequired: () => policyModule.exports.isEmailVerificationRequired(env) },
    '@/lib/google-oauth': { canLinkGoogleToLocalAccount: emailVerified => emailVerified === true },
  };
  const mod = { exports: {} };
  const code = ts.transpileModule(readFileSync(new URL('../src/lib/auth.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
  }).outputText;
  new Function('require', 'module', 'exports', 'process', code)(name => imports[name] ?? assert.fail('Unexpected import ' + name), mod, mod.exports, {
    env,
  });
  const { auth } = mod.exports;
  assert.notEqual(auth.options.advanced?.database?.validateSchema, false);
  assert.equal(auth.options.emailAndPassword?.requireEmailVerification, true);
  assert.equal(auth.options.emailVerification?.sendOnSignUp, true);
  assert.equal(auth.options.emailVerification?.autoSignInAfterVerification, true);
  assert.deepEqual(auth.options.account?.accountLinking, {
    enabled: true,
    requireLocalEmailVerified: true,
    trustedProviders: ['google'],
    allowDifferentEmails: false,
  });
  assert.equal(auth.options.socialProviders?.google, undefined, 'Google credentials are absent in this isolated test config');
  const response = await auth.handler(new Request('http://localhost:3010/api/auth/get-session', { headers: { 'x-forwarded-for': '127.0.0.1' } }));
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal(await response.json(), null);
});

test('local false flag disables email verification and uses server-side Google credentials', async () => {
  const env = {
    NODE_ENV: 'development',
    AUTH_REQUIRE_EMAIL_VERIFICATION: 'false',
    BETTER_AUTH_URL: 'http://localhost:3000',
    BETTER_AUTH_SECRET: 'local-test-only-Account-schema-00000000000000000000000000',
    GOOGLE_CLIENT_ID: 'test-google-client-id',
    GOOGLE_CLIENT_SECRET: 'test-google-client-secret',
  };
  const prisma = { _runtimeDataModel: { models: Object.fromEntries(Prisma.dmmf.datamodel.models.map(model => [model.name, model])) } };
  const unused = () => assert.fail('No account, email, or OAuth operation should run');
  const imports = {
    'better-auth': { betterAuth }, 'better-auth/api': await import('better-auth/api'),
    'better-auth/adapters/prisma': { prismaAdapter }, '@/lib/prisma': { prisma },
    'better-auth/plugins': { admin, username }, 'better-auth/plugins/admin/access': { userAc },
    '@/lib/admin-permissions': { catalogueRoles: ['Developer', 'SuperAdmin'] },
    '@/lib/hash': { hashPassword: unused, verifyPassword: unused },
    '@/lib/email': { sendVerificationEmail: unused, sendPasswordResetEmail: unused },
    '@/lib/audit': { createAuditLog: unused },
    '@/lib/validation': { passwordErrorMessage: 'Invalid password', passwordRegex: /.+/ },
    '@/lib/auth-config': { isEmailVerificationRequired: () => policyModule.exports.isEmailVerificationRequired(env) },
    '@/lib/google-oauth': { canLinkGoogleToLocalAccount: emailVerified => emailVerified === true },
  };
  const mod = { exports: {} };
  const code = ts.transpileModule(readFileSync(new URL('../src/lib/auth.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
  }).outputText;
  new Function('require', 'module', 'exports', 'process', code)(name => imports[name] ?? assert.fail('Unexpected import ' + name), mod, mod.exports, {
    env,
  });
  const { auth } = mod.exports;
  assert.equal(auth.options.emailAndPassword?.requireEmailVerification, false);
  assert.equal(auth.options.emailVerification?.sendOnSignUp, false);
  assert.equal(auth.options.socialProviders?.google?.clientId, 'test-google-client-id');
  assert.equal(auth.options.socialProviders?.google?.clientSecret, 'test-google-client-secret');
  assert.equal(auth.options.account?.accountLinking?.requireLocalEmailVerified, true);
  assert.equal(auth.options.account?.accountLinking?.allowDifferentEmails, false);
  const callbackResponse = await auth.handler(new Request('http://localhost:3000/api/auth/callback/google'));
  assert.notEqual(callbackResponse.status, 404, 'the Better Auth Google callback route is registered');
});

test('production always requires verification even when the local flag is false', async () => {
  const env = {
    NODE_ENV: 'production',
    AUTH_REQUIRE_EMAIL_VERIFICATION: 'false',
    BETTER_AUTH_URL: 'https://mugisub.example',
    BETTER_AUTH_SECRET: 'local-test-only-Account-schema-00000000000000000000000000',
  };
  const prisma = { _runtimeDataModel: { models: Object.fromEntries(Prisma.dmmf.datamodel.models.map(model => [model.name, model])) } };
  const unused = () => assert.fail('No account, email, or OAuth operation should run');
  const imports = {
    'better-auth': { betterAuth }, 'better-auth/api': await import('better-auth/api'),
    'better-auth/adapters/prisma': { prismaAdapter }, '@/lib/prisma': { prisma },
    'better-auth/plugins': { admin, username }, 'better-auth/plugins/admin/access': { userAc },
    '@/lib/admin-permissions': { catalogueRoles: ['Developer', 'SuperAdmin'] },
    '@/lib/hash': { hashPassword: unused, verifyPassword: unused },
    '@/lib/email': { sendVerificationEmail: unused, sendPasswordResetEmail: unused },
    '@/lib/audit': { createAuditLog: unused },
    '@/lib/validation': { passwordErrorMessage: 'Invalid password', passwordRegex: /.+/ },
    '@/lib/auth-config': { isEmailVerificationRequired: () => policyModule.exports.isEmailVerificationRequired(env) },
    '@/lib/google-oauth': { canLinkGoogleToLocalAccount: emailVerified => emailVerified === true },
  };
  const mod = { exports: {} };
  const code = ts.transpileModule(readFileSync(new URL('../src/lib/auth.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
  }).outputText;
  new Function('require', 'module', 'exports', 'process', code)(name => imports[name] ?? assert.fail('Unexpected import ' + name), mod, mod.exports, {
    env,
  });
  assert.equal(mod.exports.auth.options.emailAndPassword?.requireEmailVerification, true);
  assert.equal(mod.exports.auth.options.emailVerification?.sendOnSignUp, true);
});
