import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { createNeonObjectStorage } from '@/lib/neon-object-storage';
import { lockMediaObject } from '@/lib/media-object-lock';

type Db = typeof prisma;
type Storage = ReturnType<typeof createNeonObjectStorage>;

function dueIntentWhere(now: Date) {
  return {
    state: 'PENDING' as const,
    expiresAt: { lte: now },
    OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
  };
}

/** Retire expired, unattached upload intents and remove any completed orphan object. */
export async function processExpiredUploadIntents(db: Db = prisma, storage: Storage = createNeonObjectStorage(), now = new Date(), limit = 25) {
  const intents = await db.mediaUploadIntent.findMany({
    where: dueIntentWhere(now),
    orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }],
    take: Math.max(1, Math.min(limit, 100)),
    select: { id: true, bucket: true, objectKey: true, attempts: true },
  });
  const results: { id: string; status: string }[] = [];
  for (const intent of intents) {
    const claimed = await db.mediaUploadIntent.updateMany({
      where: { id: intent.id, ...dueIntentWhere(now), mediaAssetId: null },
      data: { nextAttemptAt: new Date(now.getTime() + 5 * 60 * 1000), attempts: { increment: 1 } },
    });
    if (claimed.count !== 1) { results.push({ id: intent.id, status: 'claimed_elsewhere' }); continue; }
    try {
      const status = await db.$transaction(async (tx: Prisma.TransactionClient) => {
        const current = await tx.mediaUploadIntent.findUnique({ where: { id: intent.id } });
        if (!current || current.state !== 'PENDING' || current.mediaAssetId || current.expiresAt > now ||
            current.bucket !== intent.bucket || current.objectKey !== intent.objectKey) return 'changed';
        await lockMediaObject(tx, current.bucket, current.objectKey);
        const locked = await tx.mediaUploadIntent.findUnique({ where: { id: intent.id } });
        if (!locked || locked.state !== 'PENDING' || locked.mediaAssetId || locked.expiresAt > now ||
            locked.bucket !== current.bucket || locked.objectKey !== current.objectKey) return 'changed';
        const active = await tx.mediaAsset.count({
          where: { provider: 'NEON', bucket: locked.bucket, objectKey: locked.objectKey, retiredAt: null },
        });
        if (active) {
          await tx.mediaUploadIntent.updateMany({
            where: { id: locked.id, state: 'PENDING', mediaAssetId: null },
            data: { state: 'CLEANED', nextAttemptAt: null, lastErrorCode: 'ACTIVE_REFERENCE_PRESERVED' },
          });
          return 'active_reference_preserved';
        }
        await storage.remove(locked.objectKey);
        const finalized = await tx.mediaUploadIntent.updateMany({
          where: { id: locked.id, state: 'PENDING', mediaAssetId: null },
          data: { state: 'CLEANED', nextAttemptAt: null, lastErrorCode: null },
        });
        if (finalized.count !== 1) throw new Error('INTENT_CHANGED');
        return 'cleaned';
      }, { isolationLevel: 'Serializable' });
      results.push({ id: intent.id, status });
    } catch {
      await db.mediaUploadIntent.updateMany({
        where: { id: intent.id, state: 'PENDING', mediaAssetId: null },
        data: {
          nextAttemptAt: new Date(now.getTime() + Math.min(24, 2 ** Math.min(intent.attempts, 8)) * 60 * 60 * 1000),
          lastErrorCode: 'UPLOAD_INTENT_CLEANUP_FAILED',
        },
      });
      results.push({ id: intent.id, status: 'retry_scheduled' });
    }
  }
  return results;
}

export async function processMediaCleanupJobs(db: Db = prisma, storage: Storage = createNeonObjectStorage(), now = new Date(), limit = 25) {
  const jobs = await db.mediaObjectCleanup.findMany({
    where: { completedAt: null, nextAttemptAt: { lte: now } },
    orderBy: [{ nextAttemptAt: 'asc' }, { id: 'asc' }], take: Math.max(1, Math.min(limit, 100)),
    select: { id: true, mediaAssetId: true, attempts: true },
  });
  const results: { id: string; status: string }[] = [];
  for (const job of jobs) {
    const leaseUntil = new Date(now.getTime() + 5 * 60 * 1000);
    const claimed = await db.mediaObjectCleanup.updateMany({
      where: { id: job.id, completedAt: null, nextAttemptAt: { lte: now } },
      data: { nextAttemptAt: leaseUntil, attempts: { increment: 1 } },
    });
    if (claimed.count !== 1) { results.push({ id: job.id, status: 'claimed_elsewhere' }); continue; }
    try {
      await db.$transaction(async (tx: Prisma.TransactionClient) => {
        const initial = await tx.mediaAsset.findUnique({ where: { id: job.mediaAssetId } });
        if (!initial) { await tx.mediaObjectCleanup.deleteMany({ where: { id: job.id } }); return; }
        if (initial.provider !== 'NEON' || !initial.bucket || !initial.objectKey || !initial.retiredAt) throw new Error('UNSAFE_ASSET');
        await lockMediaObject(tx, initial.bucket, initial.objectKey);
        const asset = await tx.mediaAsset.findUnique({ where: { id: job.mediaAssetId } });
        if (!asset || asset.provider !== 'NEON' || asset.bucket !== initial.bucket || asset.objectKey !== initial.objectKey || !asset.retiredAt) throw new Error('ASSET_CHANGED');
        const active = await tx.mediaAsset.count({ where: { provider: 'NEON', bucket: asset.bucket, objectKey: asset.objectKey, retiredAt: null } });
        if (active) throw new Error('ACTIVE_REFERENCE');
        await storage.remove(asset.objectKey);
        await tx.mediaUploadIntent.deleteMany({ where: { mediaAssetId: asset.id } });
        await tx.mediaObjectCleanup.deleteMany({ where: { id: job.id, completedAt: null } });
        await tx.mediaAsset.delete({ where: { id: asset.id, retiredAt: { not: null } } });
        if (asset.animeId) {
          const parent = await tx.anime.findUnique({ where: { id: asset.animeId }, select: { isPublished: true, _count: { select: { mediaAssets: true, episodes: true, seasons: true, subtitle: true } } } });
          if (parent && !parent.isPublished && !parent._count.mediaAssets && !parent._count.episodes && !parent._count.seasons && !parent._count.subtitle) {
            await tx.anime.delete({ where: { id: asset.animeId } });
          }
        }
      }, { isolationLevel: 'Serializable' });
      results.push({ id: job.id, status: 'deleted' });
    } catch {
      await db.mediaObjectCleanup.updateMany({
        where: { id: job.id, completedAt: null },
        data: { nextAttemptAt: new Date(now.getTime() + Math.min(24, 2 ** Math.min(job.attempts, 8)) * 60 * 60 * 1000), lastErrorCode: 'DELETE_OR_FINALIZE_FAILED' },
      });
      results.push({ id: job.id, status: 'retry_scheduled' });
    }
  }
  return results;
}
