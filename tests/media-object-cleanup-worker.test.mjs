import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

function load(file, imports) {
 const source=readFileSync(new URL('../src/lib/'+file,import.meta.url),'utf8');
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2023}}).outputText;
 const m={exports:{}};new Function('require','module','exports',code)(n=>imports[n]??assert.fail('unexpected '+n),m,m.exports);return m.exports;
}
const now=new Date('2030-01-01T00:00:00Z');
function env({active=false, fail=false, provider='NEON', concurrent=false, parent=true}={}) {
 const calls=[];let claimed=false;const asset={id:'asset',provider,bucket:'bucket',objectKey:'posters/key',retiredAt:new Date(),animeId:'anime'};
 const tx={
  $queryRaw:async(strings,...values)=>{calls.push(['lock',values[0]])},
  mediaAsset:{findUnique:async()=>asset,count:async()=>active?1:0,delete:async()=>calls.push(['asset-delete'])},
  mediaUploadIntent:{deleteMany:async()=>calls.push(['intent-delete'])},
  mediaObjectCleanup:{deleteMany:async()=>calls.push(['job-delete'])},
  anime:{findUnique:async()=>parent?{isPublished:false,_count:{mediaAssets:0,episodes:0,seasons:0,subtitle:0}}:null,delete:async()=>calls.push(['anime-delete'])},
 };
 const db={mediaObjectCleanup:{
  findMany:async()=>[{id:'job',mediaAssetId:'asset',attempts:0}],
  updateMany:async({where})=>{if(concurrent||claimed)return {count:0};if(where.data){} claimed=true;return {count:1}},
 },mediaAsset:tx.mediaAsset,$transaction:async fn=>fn(tx)};
 const storage={remove:async key=>{calls.push(['remove',key]);if(fail)throw Error('failed')}};
 return {db,storage,calls,loadWorker:()=>load('media-object-cleanup-worker.ts',{'@/lib/prisma':{prisma:db},'@/lib/neon-object-storage':{createNeonObjectStorage:()=>storage},'@/lib/media-object-lock':load('media-object-lock.ts',{})})};
}
test('successful cleanup locks, deletes Neon object and eligible unpublished title',async()=>{const f=env();const w=f.loadWorker();const [r]=await w.processMediaCleanupJobs(f.db,f.storage,now);assert.equal(r.status,'deleted');assert.ok(f.calls.some(x=>x[0]==='lock'));assert.ok(f.calls.some(x=>x[0]==='remove'));assert.ok(f.calls.some(x=>x[0]==='anime-delete'));});
test('active reference blocks deletion and schedules retry',async()=>{const f=env({active:true});const [r]=await f.loadWorker().processMediaCleanupJobs(f.db,f.storage,now);assert.equal(r.status,'retry_scheduled');assert.equal(f.calls.some(x=>x[0]==='remove'),false);});
test('failed delete is retryable and does not finalize rows',async()=>{const f=env({fail:true});const [r]=await f.loadWorker().processMediaCleanupJobs(f.db,f.storage,now);assert.equal(r.status,'retry_scheduled');assert.equal(f.calls.some(x=>x[0]==='asset-delete'),false);});
test('concurrent claim skips job',async()=>{const f=env({concurrent:true});const [r]=await f.loadWorker().processMediaCleanupJobs(f.db,f.storage,now);assert.equal(r.status,'claimed_elsewhere');assert.equal(f.calls.length,0);});
test('Cloudinary and external assets are preserved',async()=>{for(const provider of ['CLOUDINARY','EXTERNAL']){const f=env({provider});const [r]=await f.loadWorker().processMediaCleanupJobs(f.db,f.storage,now);assert.equal(r.status,'retry_scheduled');assert.equal(f.calls.some(x=>x[0]==='remove'),false);}});
test('cleanup advisory lock uses bucket and key in transaction scope',async()=>{let resource;const lock=load('media-object-lock.ts',{}).lockMediaObject;await lock({$queryRaw:async(strings,...values)=>{resource=values[0]}},'bucket','key');assert.equal(resource,'bucket\\0key');});

test('direct upload staging expires through existing cleanup without deleting its published destination', async () => {
  const calls = [], stageKey = 'posters/staging-key', publishedKey = 'posters/published-key';
  const expiresAt = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  const intent = { id: 'direct-staging', bucket: 'bucket', objectKey: stageKey, state: 'PENDING', mediaAssetId: null,
    ownerType: 'DirectAnime', ownerId: 'title', expiresAt, attempts: 0 };
  const updateMany = async ({ data }) => { Object.assign(intent, data); return { count: 1 }; };
  const tx = { mediaUploadIntent: { findUnique: async () => ({ ...intent }), updateMany },
    mediaAsset: { count: async ({ where }) => { assert.equal(where.objectKey, stageKey); return 0; } },
    $queryRaw: async () => {},
  };
  const db = { mediaUploadIntent: { findMany: async ({ where }) => expiresAt <= where.expiresAt.lte ? [{ ...intent }] : [], updateMany },
    $transaction: async fn => fn(tx),
  };
  const storage = { remove: async key => calls.push(key) };
  const worker = load('media-object-cleanup-worker.ts', { '@/lib/prisma': { prisma: db },
    '@/lib/neon-object-storage': { createNeonObjectStorage: () => storage },
    '@/lib/media-object-lock': { lockMediaObject: async () => {} },
  });
  assert.deepEqual(await worker.processExpiredUploadIntents(db, storage, now), []);
  assert.deepEqual(calls, []);
  const results = await worker.processExpiredUploadIntents(db, storage, expiresAt);
  assert.equal(results[0].status, 'cleaned');
  assert.deepEqual(calls, [stageKey]);
  assert.equal(calls.includes(publishedKey), false);
  assert.equal(intent.state, 'CLEANED');
});
