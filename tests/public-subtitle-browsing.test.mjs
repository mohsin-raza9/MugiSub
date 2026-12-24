import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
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
const standalone = { id: 'standalone', episodeNumber: 99, title: 'Standalone special', subtitles: [
  { id: 'english', languageName: 'English', format: 'SRT', fileUrl: '/api/subtitles/download?subtitleId=english' },
  { id: 'japanese', languageName: 'Japanese', format: 'ASS', fileUrl: '/api/subtitles/download?subtitleId=japanese' },
] };
const nodes = tree => Array.isArray(tree) ? tree.flatMap(nodes) : tree && typeof tree === 'object' ? [tree, ...nodes(tree.props?.children)] : [];

test('title page maps standalone episodes and every subtitle language alongside season groups', async () => {
  const effects = [], state = []; let index = 0;
  const hooks = { use: () => ({ slug: 'title' }), useState: initial => { const i = index++; return [state[i] ?? initial, value => { state[i] = value; }]; }, useEffect: fn => effects.push(fn) };
  const Page = load('src/app/anime/[slug]/page.tsx', {
    react: hooks, 'next/link': 'a', 'lucide-react': { ArrowLeft: 'span', ArrowDown: 'span' },
    '@/components/MediaDownloadSection': 'Downloads', '@/components/public/Catalogue': { Poster: 'Poster', titleCategory: () => 'Anime' },
  }, { fetch: async url => Response.json(url.startsWith('/api/anime/files') ? {
    contentType: 'series', seasons: [{ id: 'season', number: 1, episodes: [] }], episodes: [standalone],
  } : { id: 'title', title: 'Fixture', type: 'TV' }) });
  Page({ params: Promise.resolve({ slug: 'title' }) }); effects[0]();
  await new Promise(resolve => setImmediate(resolve));
  index = 0;
  const tree = Page({ params: Promise.resolve({ slug: 'title' }) });
  const downloads = nodes(tree).find(node => node.type === 'Downloads');
  assert.equal(downloads.props.episodes[0].title, standalone.title);
  assert.deepEqual(downloads.props.episodes[0].files.map(file => file.subtitleLang), ['English', 'Japanese']);
  assert.equal(downloads.props.seasons.length, 1);
});

test('series subtitle interface renders standalone episodes and all download variants', () => {
  const Downloads = load('src/components/MediaDownloadSection.tsx', { 'lucide-react': { Download: 'span', Captions: 'span' } });
  const html = renderToStaticMarkup(createElement(Downloads, { contentType: 'series', seasons: [{ id: 'season', number: 1, episodes: [] }],
    episodes: [{ ...standalone, files: standalone.subtitles.map(file => ({ ...file, subtitleLang: file.languageName })) }] }));
  assert.ok(html.includes('Other episodes'));
  assert.ok(html.includes('Standalone special'));
  assert.ok(html.includes('Download English SRT'));
  assert.ok(html.includes('Download Japanese ASS'));
});
