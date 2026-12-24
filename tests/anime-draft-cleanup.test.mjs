import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source=readFileSync(new URL('../src/lib/anime-draft-cleanup.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2023}}).outputText;
function fixture(assets=[]){
 const calls=[]; const tx={
 anime:{findUnique:async ({where})=>where.id==='d1'?{id:'d1',isPublished:false,_count:{seasons:0,episodes:0,subtitle:0}}:null,delete:async x=>calls.push(['delete',x])},
 mediaAsset:{findMany:async()=>assets,count:async ({where})=>where.id?0:0,updateMany:async x=>calls.push(['retire',x])},
 mediaObjectCleanup:{findUnique:async()=>null,create:async x=>calls.push(['queue',x])}
 }; const db={...tx,$transaction:async fn=>fn(tx)};
 const m={exports:{}}; new Function('require','module','exports',compiled)(n=>n==='@/lib/prisma'?{prisma:db}:assert.fail(n),m,m.exports);return {...m.exports,calls};
}
test('queues Neon cleanup and preserves Cloudinary while respecting references',async()=>{const f=fixture([{id:'n',provider:'NEON',bucket:'b',objectKey:'posters/x',retiredAt:null},{id:'c',provider:'CLOUDINARY',bucket:null,objectKey:null,retiredAt:null}]);const [r]=await f.cleanAnimeDrafts(['d1'],undefined,new Date());assert.equal(r.status,'cleanup_queued_draft_retained');assert.equal(r.queuedNeon,1);assert.equal(r.preservedCloudinary,1);assert.equal(f.calls.filter(x=>x[0]==='queue').length,1);assert.equal(f.calls.some(x=>x[0]==='delete'),false);});
test('deletes empty drafts idempotently and skips dependents/published',async()=>{const f=fixture();const [a,b]=await f.cleanAnimeDrafts(['d1','d1','missing']);assert.equal(a.status,'deleted');assert.equal(b.status,'not_found');assert.equal(f.calls.filter(x=>x[0]==='delete').length,1);});
