import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { loadDashboardData, userActivityWhere } from '../src/lib/user-dashboard-query.ts';

const page = readFileSync(new URL('../src/app/profile/page.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/app/profile/dashboard.module.css', import.meta.url), 'utf8');
const shell = readFileSync(new URL('../src/components/public/PublicSiteShell.tsx', import.meta.url), 'utf8');

test('unauthenticated profile redirects to sign-in and blocked users cannot see dashboard data', () => {
  assert.match(page, /if \(!session\?\.user\) redirect\('\/auth\?redirect=%2Fprofile'\)/);
  assert.match(page, /if \(session\.user\.banned\) redirect\('\/'\)/);
  assert.ok(page.indexOf('if (session.user.banned)') < page.indexOf('prisma.profile.findUnique'));
});

test('activity filters are scoped to the authenticated user', () => {
  const alice = userActivityWhere('alice');
  const bob = userActivityWhere('bob');
  assert.deepEqual(alice, { profile: { userId: 'alice' }, reviews: { userId: 'alice' }, subtitleUploads: { uploadedById: 'alice' } });
  assert.notDeepEqual(alice, bob);
  assert.match(page, /where: where\.profile/);
  assert.match(page, /where: where\.reviews/);
  assert.match(page, /where: where\.subtitleUploads/);
});

test('unsupported account data has honest empty states and published updates only', () => {
  assert.match(page, /MugiSub does not currently store favorite titles/);
  assert.match(page, /Downloads are counted in aggregate, not saved per account/);
  assert.match(page, /No account activity yet/);
  assert.match(page, /No published anime updates yet/);
  assert.match(page, /isPublished: true, relatedAnime/);
  assert.doesNotMatch(page, /prisma\.(favorite|downloadHistory|notification|gameActivity)/);
});

test('profile is inside the public shell and has responsive single-column breakpoints', () => {
  assert.match(shell, /pathname === '\/profile'/);
  assert.match(css, /@media \(max-width: 800px\)[\s\S]*?grid-template-columns: 1fr/);
  assert.match(css, /@media \(max-width: 520px\)/);
  assert.match(css, /min-width: 0/);
  assert.match(page, /href="\/#anime-game-title"/);
});

test('authenticated user with no optional records receives successful empty sections', async () => {
  const dashboard = await loadDashboardData({
    profile: async () => null,
    reviews: async () => [],
    uploads: async () => [],
    updates: async () => [],
  });
  assert.deepEqual(dashboard.profile, { data: null, error: false });
  assert.deepEqual(dashboard.reviews, { data: [], error: false });
  assert.deepEqual(dashboard.uploads, { data: [], error: false });
  assert.deepEqual(dashboard.updates, { data: [], error: false });
});

test('one failed optional query leaves all other dashboard sections available', async () => {
  const dashboard = await loadDashboardData({
    profile: async () => ({ displayName: 'Mugi' }),
    reviews: async () => { throw new Error('query timeout'); },
    uploads: async () => [{ id: 'owned-upload' }],
    updates: async () => [{ id: 'published-news' }],
  });
  assert.equal(dashboard.reviews.error, true);
  assert.deepEqual(dashboard.reviews.data, []);
  assert.equal(dashboard.profile.data.displayName, 'Mugi');
  assert.equal(dashboard.uploads.data[0].id, 'owned-upload');
  assert.equal(dashboard.updates.data[0].id, 'published-news');
  assert.match(page, /dashboard\.reviews\.error \|\| dashboard\.uploads\.error/);
});

test('dashboard keeps account email while removing the profile verification badge', () => {
  assert.match(page, /<p>\{session\.user\.email\}<\/p>/);
  assert.doesNotMatch(page, /Email verified|Email not verified|emailStatus/);
  assert.match(page, /Email status[\s\S]*?session\.user\.emailVerified/);
});

test('game banner and feedback actions retain destinations and use compact share arrows', () => {
  assert.match(page, /className=\{styles\.gameCard\} href="\/#anime-game-title"/);
  assert.match(page, /<span className=\{styles\.gameTitle\}>Play Anime Game<\/span>/);
  assert.match(page, /<Link href="\/contact">Send feedback <ShareArrow \/>/);
  assert.match(page, /<Link href="\/contact">Report a bug <ShareArrow \/>/);
  assert.match(page, /<Link href="\/contact">Suggest a feature <ShareArrow \/>/);
  assert.match(page, /function ShareArrow\(\)/);
  assert.match(css, /padding: 15px 20px/);
});
