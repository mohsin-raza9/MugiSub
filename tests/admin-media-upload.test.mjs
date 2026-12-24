import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../src/app/api/admin/media/route.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 } });
function load(authError = null) {
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => {
    if (name === 'next/server') return { NextResponse: { json: (body, init) => Response.json(body, init) } };
    if (name === '@/lib/server-auth') return { requireAdminRole: async () => ({ errorResponse: authError }) };
    assert.fail('Unexpected import ' + name);
  }, mod, mod.exports);
  return mod.exports.POST;
}

test('legacy multipart endpoint requires admin auth and rejects without reading file contents', async () => {
  const denied = Response.json({ error: 'Forbidden' }, { status: 403 });
  assert.equal(await (await load(denied)()).status, 403);
  let formDataCalled = false;
  const request = { formData: async () => { formDataCalled = true; throw new Error('must not be called'); } };
  const response = await load()(request);
  assert.equal(response.status, 415);
  assert.equal(formDataCalled, false);
});
