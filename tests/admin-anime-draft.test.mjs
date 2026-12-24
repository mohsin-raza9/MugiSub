import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
const path = new URL('../src/app/api/admin/anime/draft/route.ts', import.meta.url);
const source = readFileSync(path, 'utf8');
function load(authError = null) {
  const writes = [];
  const prisma = { anime: { async create(input) { writes.push(input); return { id: 'draft-1' }; } } };
  const imports = {
    'next/server': { NextResponse: { json: Response.json } },
    '@/lib/server-auth': { requireAdminRole: async () => ({ errorResponse: authError }) },
    '@/lib/prisma': { prisma },
    '@prisma/client': { AnimeStatus: { Upcoming: 'Upcoming' }, AnimeType: {} },
  };
  const mod = { exports: {} };
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 } });
  new Function('require','module','exports',outputText)(name => imports[name] ?? assert.fail(name),mod,mod.exports);
  return { POST: mod.exports.POST, writes };
}
const request = body => new Request('http://localhost/api/admin/anime/draft', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
test('draft creation requires admin and creates unpublished owner', async () => {
  const denied = load(Response.json({ error:'Forbidden' }, { status:403 }));
  assert.equal((await denied.POST(request({title:'Title',type:'Movie'}))).status,403);
  assert.equal(denied.writes.length,0);
  const allowed=load();
  const response=await allowed.POST(request({title:'Title',type:'Movie'}));
  assert.equal(response.status,201);
  assert.equal((await response.json()).id,'draft-1');
  assert.equal(allowed.writes[0].data.isPublished,false);
  assert.equal(allowed.writes[0].data.title,'Title');
});
test('invalid draft cannot create an owner', async () => {
  const api=load();
  assert.equal((await api.POST(request({title:' ',type:'Movie'}))).status,400);
  assert.equal(api.writes.length,0);
});
