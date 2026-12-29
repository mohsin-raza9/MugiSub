import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { handleOAuthUserInfo } from 'better-auth/oauth2';

const helperSource = readFileSync(new URL('../src/lib/google-oauth.ts', import.meta.url), 'utf8');
const helperCode = ts.transpileModule(helperSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
}).outputText;
const helperModule = { exports: {} };
new Function('module', 'exports', helperCode)(helperModule, helperModule.exports);
const { canLinkGoogleToLocalAccount, getGoogleOAuthErrorCallbackURL, getGoogleOAuthErrorMessage } = helperModule.exports;
const authBoxSource = readFileSync(new URL('../src/components/AuthBox.tsx', import.meta.url), 'utf8');
const authSource = readFileSync(new URL('../src/lib/auth.ts', import.meta.url), 'utf8');
const callbackRouteSource = readFileSync(new URL('../src/app/api/auth/[...all]/route.ts', import.meta.url), 'utf8');

test('successful OAuth uses the safe destination for sign-in and callback routing', () => {
  const destination = '/admin/anime?tab=episodes';
  assert.match(authBoxSource, /const destination = getAuthDestination\(\)/);
  assert.match(authBoxSource, /callbackURL: destination/);
  assert.match(authBoxSource, /authClient\.signIn\.social/);
  assert.match(callbackRouteSource, /toNextJsHandler\(auth\)/);
  assert.match(callbackRouteSource, /export function GET/);
  assert.match(callbackRouteSource, /export function POST/);
  assert.equal(getGoogleOAuthErrorCallbackURL(destination), '/auth?redirect=%2Fadmin%2Fanime%3Ftab%3Depisodes&oauthError=1');
});

test('account_not_linked gets the verified-email guidance from either OAuth query parameter', () => {
  for (const params of [
    new URLSearchParams({ error: 'account_not_linked' }),
    new URLSearchParams({ error: 'account not linked', oauthError: '1' }),
    new URLSearchParams({ error: 'email_not_verified' }),
  ]) {
    assert.match(getGoogleOAuthErrorMessage(params), /existing MugiSub email must be verified/i);
  }
  assert.match(getGoogleOAuthErrorMessage(new URLSearchParams({ oauthError: '1' })), /Google sign-in could not be completed/i);
});

test('unsafe OAuth destinations continue to fall back through the existing same-origin validator', () => {
  const safeRedirectSource = readFileSync(new URL('../src/lib/safe-redirect.ts', import.meta.url), 'utf8');
  assert.match(authBoxSource, /getSafeAuthRedirect\(params\.get\('redirect'\), params\.get\('callbackUrl'\), window\.location\.origin\)/);
  assert.match(safeRedirectSource, /destination\.origin !== origin/);
  assert.match(safeRedirectSource, /value\.startsWith\('\/\/'\)/);
});

test('unverified local email cannot use explicit Google linking; server guard and implicit-link policy remain enforced', () => {
  assert.equal(canLinkGoogleToLocalAccount(true), true);
  assert.equal(canLinkGoogleToLocalAccount(false), false);
  assert.equal(canLinkGoogleToLocalAccount(undefined), false);
  assert.match(authBoxSource, /authClient\.linkSocial\(\{/);
  assert.match(authSource, /ctx\.path === "\/link-social"[\s\S]*?canLinkGoogleToLocalAccount\(currentSession\.user\.emailVerified\)/);
  assert.match(authSource, /requireLocalEmailVerified: true/);
  assert.match(authSource, /allowDifferentEmails: false/);
});

test('Better Auth refuses implicit Google linking to an unverified local email without creating or linking an account', async () => {
  let accountWrites = 0;
  const localUser = { id: 'existing-local-user', email: 'existing@example.test', emailVerified: false };
  const context = {
    context: {
      baseURL: 'http://localhost:3000',
      trustedProviders: ['google'],
      options: { account: { accountLinking: { enabled: true, requireLocalEmailVerified: true, trustedProviders: ['google'], allowDifferentEmails: false } } },
      logger: { warn() {}, error() {} },
      internalAdapter: {
        findAccountOwnerByKey: async () => null,
        findUserByEmail: async () => ({ user: localUser, accounts: [] }),
        linkAccount: async () => { accountWrites += 1; throw new Error('must not link'); },
        createAccount: async () => { accountWrites += 1; throw new Error('must not create an account'); },
        createUser: async () => { accountWrites += 1; throw new Error('must not create a user'); },
      },
    },
  };
  const result = await handleOAuthUserInfo(context, {
    account: { providerId: 'google', accountId: 'provider-user-id' },
    userInfo: { id: 'provider-user-id', email: localUser.email, emailVerified: true, name: 'Existing User' },
  });

  assert.equal(result.error, 'account not linked');
  assert.equal(accountWrites, 0);
});
