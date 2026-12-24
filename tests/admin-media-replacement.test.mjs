import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
const require = createRequire(import.meta.url);
const jsx = require('react/jsx-runtime');
const nodes = tree => Array.isArray(tree) ? tree.flatMap(nodes) : tree && typeof tree === 'object' ? [tree, ...nodes(tree.props?.children)] : [];

test('replacement control forwards the current asset ID and never queues deletion when upload fails', async () => {
  const calls = [], states = [];
  const mod = { exports: {} };
  const imports = {
    'react/jsx-runtime': jsx,
    react: { useState: initial => [initial, value => states.push(value)] },
    '@/utils/admin-media-upload': { uploadAdminMedia: async (...args) => { calls.push(args); throw Error('fixture offline'); } },
    '@/utils/admin-media-cleanup': { cleanupAdminMediaReference: () => assert.fail('Replacement must not retire current media on the client') },
  };
  const code = ts.transpileModule(readFileSync(new URL('../src/components/admin/uploads/NeonUpload.tsx', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  new Function('require', 'module', 'exports', code)(name => imports[name] ?? assert.fail('Unexpected import ' + name), mod, mod.exports);
  const tree = mod.exports.default({ kind: 'posters', ownerId: 'title', currentAssetId: 'old-asset', currentUrl: '/api/media?fixture', onUpload: () => assert.fail('Must not report success') });
  nodes(tree).find(node => node.type === 'input' && node.props.type === 'file').props.onChange({ target: { files: [new File(['fixture'], 'image.jpg')], value: 'fixture' } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls[0][5], 'old-asset');
  assert.ok(states.includes('fixture offline'));
});
