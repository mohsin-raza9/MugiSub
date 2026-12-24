import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

type Db = typeof prisma;
export async function listAbandonedAnimeDrafts(db: Db = prisma, cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000)) {
  return db.anime.findMany({
    where: { isPublished: false, createdAt: { lt: cutoff }, seasons: { none: {} }, episodes: { none: {} } },
    select: { id: true, title: true, createdAt: true, _count: { select: { mediaAssets: true } } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
}
export async function cleanAnimeDrafts(ids: string[], db: Db = prisma, now = new Date()) {
  const results: { id: string; status: string; queuedNeon: number; preservedCloudinary: number }[] = [];
  for (const id of [...new Set(ids)]) {
    try {
      const result = await db.$transaction(async (tx: Prisma.TransactionClient) => {
        const anime = await tx.anime.findUnique({ where: { id }, select: { id: true, isPublished: true } });
        if (!anime) return { id, status: 'not_found', queuedNeon: 0, preservedCloudinary: 0 };
        if (anime.isPublished) return { id, status: 'published', queuedNeon: 0, preservedCloudinary: 0 };
        const dependencies = await tx.anime.findUnique({ where: { id }, select: { _count: { select: { seasons: true, episodes: true, subtitle: true } } } });
        if (!dependencies || dependencies._count.seasons || dependencies._count.episodes || dependencies._count.subtitle) {
          return { id, status: 'has_dependents', queuedNeon: 0, preservedCloudinary: 0 };
        }
        const assets = await tx.mediaAsset.findMany({ where: { animeId: id }, select: { id: true, provider: true, bucket: true, objectKey: true, retiredAt: true } });
        let queuedNeon = 0; let preservedCloudinary = 0;
        for (const asset of assets) {
          if (asset.provider === 'CLOUDINARY' || asset.provider === 'EXTERNAL') { preservedCloudinary++; continue; }
          if (asset.provider !== 'NEON' || !asset.bucket || !asset.objectKey) continue;
          const activeReferences = await tx.mediaAsset.count({ where: { provider: 'NEON', bucket: asset.bucket, objectKey: asset.objectKey, retiredAt: null, id: { not: asset.id } } });
          if (activeReferences) return { id, status: 'active_reference', queuedNeon, preservedCloudinary };
          await tx.mediaAsset.updateMany({ where: { id: asset.id, retiredAt: null }, data: { retiredAt: now } });
          const existing = await tx.mediaObjectCleanup.findUnique({ where: { mediaAssetId: asset.id } });
          if (!existing) {
            await tx.mediaObjectCleanup.create({ data: { mediaAssetId: asset.id, nextAttemptAt: now } });
            queuedNeon++;
          }
        }
        // MediaAsset and cleanup FKs are Restrict: retain the draft row while asset rows exist.
        if (assets.length) return { id, status: 'cleanup_queued_draft_retained', queuedNeon, preservedCloudinary };
        await tx.anime.delete({ where: { id } });
        return { id, status: 'deleted', queuedNeon, preservedCloudinary };
      }, { isolationLevel: 'Serializable' });
      results.push(result);
    } catch { results.push({ id, status: 'failed', queuedNeon: 0, preservedCloudinary: 0 }); }
  }
  return results;
}
