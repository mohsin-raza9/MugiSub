import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../src/utils/admin-media-cleanup.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 } }).outputText;
function load() {
  const calls = [];
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', code)(name => {
    if (name === '@/utils/upload') return { deleteFromCloudinary: async id => { calls.push(['cloudinary', id]); } };
    assert.fail('Unexpected import ' + name);
  }, mod, mod.exports);
  return { ...mod.exports, calls };
}

test('Neon assets use retirement lifecycle and never call Cloudinary deletion', async () => {
  const api = load();
  const result = await api.cleanupAdminMediaReference({ assetId: 'neon-asset', url: '/api/media?animeId=a&kind=POSTER' }, {
    retireNeon: async id => api.calls.push(['neon-retire', id]),
  });
  assert.equal(result, 'NEON');
  assert.deepEqual(api.calls, [['neon-retire', 'neon-asset']]);
});

test('genuine legacy Cloudinary URLs retain Cloudinary deletion behavior', async () => {
  const api = load();
  const result = await api.cleanupAdminMediaReference({ url: 'https://res.cloudinary.com/mugisub/image/upload/poster.jpg', publicId: 'legacy/poster' });
  assert.equal(result, 'CLOUDINARY');
  assert.deepEqual(api.calls, [['cloudinary', 'legacy/poster']]);
});

test('external and non-Cloudinary URLs never call Cloudinary deletion', async () => {
  const api = load();
  assert.equal(await api.cleanupAdminMediaReference({ url: 'https://media.example.test/poster.jpg', publicId: 'external-id' }), 'PRESERVED');
  assert.equal(await api.cleanupAdminMediaReference({ url: '/api/media?animeId=a&kind=POSTER', publicId: 'not-a-cloudinary-id' }), 'PRESERVED');
  assert.equal(api.calls.length, 0);
});

test('retirement API queues Neon assets but rejects Cloudinary and external providers', async () => {
  const routeSource = readFileSync(new URL('../src/app/api/admin/media/[assetId]/retire/route.ts', import.meta.url), 'utf8');
  const routeCode = ts.transpileModule(routeSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 } }).outputText;
  async function routeFor(provider) {
    const calls = [];
    const asset = { id: 'asset-1', provider, bucket: provider === 'NEON' ? 'bucket' : null, objectKey: provider === 'NEON' ? 'posters/key' : null, retiredAt: null };
    const tx = {
      mediaAsset: { findUnique: async () => ({ ...asset }), updateMany: async args => { calls.push(['retire', args]); asset.retiredAt = new Date(); return { count: 1 }; } },
      mediaObjectCleanup: { upsert: async args => calls.push(['queue', args]) },
    };
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', routeCode)(name => {
      if (name === 'next/server') return { NextResponse: { json: (body, init) => Response.json(body, init) } };
      if (name === '@/lib/prisma') return { prisma: { $transaction: async callback => callback(tx) } };
      if (name === '@/lib/media-object-lock') return { lockMediaObject: async () => calls.push(['lock']) };
      if (name === '@/lib/server-auth') return { requireAdminRole: async () => ({ errorResponse: null }) };
      assert.fail('Unexpected import ' + name);
    }, mod, mod.exports);
    return { response: await mod.exports.POST(new Request('http://localhost'), { params: Promise.resolve({ assetId: 'asset-1' }) }), calls };
  }
  const neon = await routeFor('NEON');
  assert.equal(neon.response.status, 200);
  assert.ok(neon.calls.some(call => call[0] === 'lock'));
  assert.ok(neon.calls.some(call => call[0] === 'retire'));
  assert.ok(neon.calls.some(call => call[0] === 'queue'));
  for (const provider of ['CLOUDINARY', 'EXTERNAL']) {
    const legacy = await routeFor(provider);
    assert.equal(legacy.response.status, 409);
    assert.equal(legacy.calls.length, 0);
  }
});
