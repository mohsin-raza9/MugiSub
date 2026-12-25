import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
function load(file, imports, globals = {}) {
  const mod = { exports: {} };
  const code = ts.transpileModule(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  new Function('require', 'module', 'exports', ...Object.keys(globals), code)(name => Object.hasOwn(imports, name) ? imports[name] : require(name), mod, mod.exports, ...Object.values(globals));
  return mod.exports.default;
}

test('overview ignores the request superseded by effect cleanup and accepts the current response', async () => {
  const effects = [], state = []; let index = 0, fetchCount = 0;
  const hooks = {
    useState: initial => { const i = index++; return [state[i] ?? initial, value => { state[i] = typeof value === 'function' ? value(state[i]) : value; }]; },
    useEffect: effect => effects.push(effect),
  };
  const Dashboard = load('src/components/admin/AdminAnalyticsDashboard.tsx', {
    react: hooks, 'next/link': 'a', 'lucide-react': { Captions: 'span', Clapperboard: 'span', LoaderCircle: 'span', RefreshCw: 'span' },
    '@/lib/auth-client': { authClient: { useSession: () => ({ data: { user: { role: 'Developer' } } }) } },
  }, { fetch: (_url, { signal }) => {
    fetchCount++;
    if (fetchCount === 1) return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    return Promise.resolve(Response.json({ totalUsers: 0, logins: { buckets: [], current: { current: 0, previous: 0, changePercent: 0 }, uniqueUsers: { current: 0, previous: 0, changePercent: 0 } }, newUsers: { current: 0, previous: 0, changePercent: 0 }, publishedSubtitles: { total: 0, categories: { Movie: 0, 'TV Series': 0, Drama: 0, Anime: 0 }, unmapped: 0 }, recentUploads: [] }));
  } });

  Dashboard();
  const cleanup = effects[0]();
  cleanup();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state[4], null);

  effects[0]();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state[0].publishedSubtitles.total, 0);
  assert.equal(state[4], null);
});
