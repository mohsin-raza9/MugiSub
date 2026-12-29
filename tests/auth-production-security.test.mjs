import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';

const nodeRequire = createRequire(import.meta.url);

const source = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const auth = source('../src/lib/auth.ts');
const authBox = source('../src/components/AuthBox.tsx');
const middleware = source('../src/middleware.ts');
const nextConfig = source('../next.config.ts');
const safeRedirectSource = source('../src/lib/safe-redirect.ts');
const validationSource = source('../src/lib/validation.ts');
const serverAuth = source('../src/lib/server-auth.ts');

function loadCommonJs(tsSource) {
  const output = ts.transpileModule(tsSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
  }).outputText;
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', output)(nodeRequire, loaded, loaded.exports);
  return loaded.exports;
}

test('auth policy keeps production verification, reset revocation, bounded auth limits, and safe OAuth origin checks', () => {
  const policy = loadCommonJs(source('../src/lib/auth-config.ts'));
  assert.equal(policy.isEmailVerificationRequired({ NODE_ENV: 'production', AUTH_REQUIRE_EMAIL_VERIFICATION: 'false' }), true);
  assert.equal(policy.isEmailVerificationRequired({ NODE_ENV: 'development', AUTH_REQUIRE_EMAIL_VERIFICATION: 'false' }), false);
  assert.match(auth, /revokeSessionsOnPasswordReset:\s*true/);
  assert.match(auth, /trustedOrigins:\s*\[baseURL\]/);
  assert.match(auth, /"\/sign-in\/email":\s*\{ window: 60, max: 5 \}/);
  assert.match(auth, /"\/sign-up\/email":\s*\{ window: 60, max: 3 \}/);
  assert.match(auth, /"\/request-password-reset":\s*\{ window: 60, max: 3 \}/);
  assert.match(auth, /requireLocalEmailVerified:\s*true/);
  assert.match(auth, /allowDifferentEmails:\s*false/);
  assert.match(auth, /expiresIn:\s*60 \* 60 \* 24 \* 30/);
  assert.match(auth, /updateAge:\s*60 \* 60 \* 24/);
  assert.match(auth, /cookieCache:\s*\{\s*enabled:\s*false/);
  assert.match(middleware, /disableCookieCache", "true"/);
  assert.match(serverAuth, /session\.user\.banned/);
  assert.match(serverAuth, /canAccessAdmin\(session\.user\.role, scope\)/);
  assert.match(auth, /BETTER_AUTH_URL must be configured in production/);
  assert.match(auth, /BETTER_AUTH_URL must be an HTTPS origin in production/);
});

test('installed Better Auth session cookie defaults are HttpOnly, SameSite Lax, and secure for HTTPS base URLs', () => {
  const cookies = source('../node_modules/better-auth/dist/cookies/index.mjs');
  assert.match(cookies, /sameSite:\s*"lax"/);
  assert.match(cookies, /httpOnly:\s*true/);
  assert.match(cookies, /baseURLString\.startsWith\("https:\/\/"\)/);
  assert.match(cookies, /crossSubdomainEnabled\s*=\s*!!options\.advanced\?\.crossSubDomainCookies\?\.enabled/);
});

test('login and duplicate-signup failures use account-agnostic messages while local validation remains enforced', () => {
  assert.match(authBox, /Unable to sign in with those details/);
  assert.match(authBox, /We couldn’t create the account with those details/);
  assert.doesNotMatch(authBox, /That email is already registered/);
  assert.doesNotMatch(authBox, /This account is disabled/);
  assert.match(authBox, /router\.replace\("\/"\)/, 'logout replaces the private history entry');

  const { loginSchema, authRegisterSchema, passwordRegex } = loadCommonJs(validationSource);
  assert.equal(loginSchema.safeParse({ identifier: 'person@example.test', password: 'x' }).success, true);
  assert.equal(authRegisterSchema.safeParse({ name: 'User', email: 'bad', password: 'weak', confirmPassword: 'weak' }).success, false);
  assert.equal(passwordRegex.test('GoodPass1!'), true);
});

test('protected page responses and redirects are private and cannot be restored from browser cache', () => {
  assert.match(middleware, /Cache-Control", "private, no-store, max-age=0, must-revalidate"/);
  assert.match(middleware, /markPrivate\(NextResponse\.redirect\(loginUrl\)\)/);
  assert.match(middleware, /markPrivate\(NextResponse\.redirect\(new URL\("\/", request\.url\)\)\)/);
  assert.match(nextConfig, /source: "\/profile\/:path\*"[\s\S]*?Cache-Control/);
  assert.match(nextConfig, /source: "\/admin\/:path\*"[\s\S]*?Cache-Control/);
  assert.match(nextConfig, /source: "\/api\/auth\/:path\*"[\s\S]*?no-store/);
});

test('redirect validation rejects protocol-relative, encoded slash, and cross-origin destinations', () => {
  const { getSafeInternalRedirect } = loadCommonJs(safeRedirectSource);
  assert.equal(getSafeInternalRedirect('/profile?tab=history', 'https://mugi.example'), '/profile?tab=history');
  assert.equal(getSafeInternalRedirect('//evil.example/path', 'https://mugi.example'), '/');
  assert.equal(getSafeInternalRedirect('/%2f%2fevil.example', 'https://mugi.example'), '/');
  assert.equal(getSafeInternalRedirect('https://evil.example', 'https://mugi.example'), '/');
});
