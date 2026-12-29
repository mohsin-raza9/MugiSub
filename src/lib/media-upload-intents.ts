import { MediaKind } from '@prisma/client';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { createNeonObjectStorage, NeonStorageError, type NeonAssetType } from '@/lib/neon-object-storage';
import { lockMediaObject } from '@/lib/media-object-lock';
import { processExpiredUploadIntents } from '@/lib/media-object-cleanup-worker';

const kindMap: Record<NeonAssetType, MediaKind> = {
  subtitles: MediaKind.SUBTITLE, posters: MediaKind.POSTER, banners: MediaKind.BANNER,
  thumbnails: MediaKind.THUMBNAIL, trailers: MediaKind.TRAILER,
};
type Owner = { animeId: string } | { subtitleId: string };
type Input = { kind: NeonAssetType; filename: string; body: Uint8Array | AsyncIterable<Uint8Array>; owner: Owner; slot?: number; replaceAssetId?: string };
type PersistedIntent = {
  id: string; bucket: string; objectKey: string; kind: MediaKind; ownerType: string; ownerId: string;
  slot: number; originalName: string; mimeType: string; state: string; mediaAssetId: string | null; expiresAt: Date;
};
export class MediaUploadError extends Error {
  constructor(readonly status: number, message: string) { super(message); this.name = 'MediaUploadError'; }
}
function ownerIdentity(owner: Owner) {
  if ('animeId' in owner && owner.animeId && !('subtitleId' in owner)) return { ownerType: 'Anime', ownerId: owner.animeId, relation: { animeId: owner.animeId } };
  if ('subtitleId' in owner && owner.subtitleId && !('animeId' in owner)) return { ownerType: 'Subtitle', ownerId: owner.subtitleId, relation: { subtitleId: owner.subtitleId } };
  return null;
}
function ownerForKind(kind: NeonAssetType, owner: Owner) {
  const identity = ownerIdentity(owner);
  if (!identity || (kind === 'subtitles') !== (identity.ownerType === 'Subtitle')) return null;
  return identity;
}
async function findOwner(db: Pick<typeof prisma, 'anime' | 'subtitle'> | Prisma.TransactionClient, ownerType: string, ownerId: string) {
  if (ownerType === 'Anime') return db.anime.findUnique({ where: { id: ownerId }, select: { id: true } });
  if (ownerType === 'Subtitle') {
    const subtitle = await db.subtitle.findUnique({ where: { id: ownerId }, select: { id: true, animeId: true, episodeId: true, episode: { select: { animeId: true } } } });
    if (!subtitle || (!subtitle.animeId && !subtitle.episodeId) || (subtitle.episodeId && subtitle.animeId && subtitle.animeId !== subtitle.episode?.animeId)) return null;
    return subtitle;
  }
  return null;
}

export async function uploadMediaWithIntent(input: Input, deps: {
  db?: typeof prisma;
  storage?: ReturnType<typeof createNeonObjectStorage>;
  now?: () => Date;
} = {}) {
  const db = deps.db ?? prisma;
  const storage = deps.storage ?? createNeonObjectStorage();
  const now = deps.now ?? (() => new Date());
  const slot = input.slot ?? 0;
  const identity = ownerForKind(input.kind, input.owner);
  if (!identity || !Number.isInteger(slot) || slot < 0 || slot > 99 || typeof input.filename !== 'string' || input.filename.length > 255 ||
      (input.replaceAssetId !== undefined && !/^[A-Za-z0-9_-]{1,128}$/.test(input.replaceAssetId))) {
    throw new MediaUploadError(400, 'Invalid media owner, slot or file');
  }
  const extension = input.filename.split('.').pop()?.toLowerCase() ?? '';
  const mimeType = await storage.expectedContentType(input.kind, input.filename);
  if (!mimeType) throw new MediaUploadError(400, 'Invalid media file');
  if (!await findOwner(db, identity.ownerType, identity.ownerId)) throw new MediaUploadError(404, 'Media owner not found');

  let key: string;
  try { key = storage.reserveKey(input.kind, input.filename); }
  catch { throw new MediaUploadError(400, 'Invalid media file'); }
  const bucket = storage.bucket;
  const expiresAt = new Date(now().getTime() + 60 * 60 * 1000);
  const intent = await db.mediaUploadIntent.create({
    data: {
      bucket, objectKey: key, kind: kindMap[input.kind], ownerType: identity.ownerType,
      ownerId: identity.ownerId, slot, originalName: input.filename, mimeType,
      state: 'PENDING', expiresAt,
    },
    select: { id: true, state: true },
  });
  let uploaded = false;
  try {
    await storage.uploadAtKey(key, input.body);
    uploaded = true;
    const object = await storage.head(key);
    if (typeof object.sizeBytes !== 'number' || object.sizeBytes < 1 || object.contentType !== mimeType) throw new Error('Verification failed');
    const asset = await db.$transaction(async (tx: Prisma.TransactionClient) => {
      await lockMediaObject(tx, bucket, key);
      const current: PersistedIntent | null = await tx.mediaUploadIntent.findUnique({ where: { id: intent.id } });
      if (!current || current.state !== 'PENDING' || current.mediaAssetId || current.expiresAt <= now() ||
          current.ownerType !== identity.ownerType || current.ownerId !== identity.ownerId ||
          current.kind !== kindMap[input.kind] || current.slot !== slot || current.originalName !== input.filename ||
          current.mimeType !== mimeType || current.bucket !== bucket || current.objectKey !== key) {
        throw new Error('Intent does not match upload');
      }
      if (!await findOwner(tx, current.ownerType, current.ownerId)) throw new Error('Owner removed');
      if (input.replaceAssetId) {
        const previous = await tx.mediaAsset.findUnique({ where: { id: input.replaceAssetId } });
        const ownerMatches = identity.ownerType === 'Anime'
          ? previous?.animeId === identity.ownerId : previous?.subtitleId === identity.ownerId;
        if (!previous || !ownerMatches || previous.provider !== 'NEON' || previous.retiredAt ||
            previous.kind !== current.kind || previous.slot !== slot || !previous.bucket || !previous.objectKey) {
          throw new Error('Replacement asset changed or does not match owner and slot');
        }
        await lockMediaObject(tx, previous.bucket, previous.objectKey);
        // Retire and queue the old object only in the transaction that attaches its replacement.
        // A failed upload or transaction leaves the current media and its delivery URL intact.
        const retired = await tx.mediaAsset.updateMany({
          where: { id: previous.id, retiredAt: null }, data: { retiredAt: now() },
        });
        if (retired.count !== 1) throw new Error('Replacement asset already retired');
        await tx.mediaObjectCleanup.upsert({
          where: { mediaAssetId: previous.id },
          create: { mediaAssetId: previous.id, nextAttemptAt: now() }, update: {},
        });
      }
      const created = await tx.mediaAsset.create({
        data: {
          ...identity.relation, kind: current.kind, slot: current.slot, provider: 'NEON',
          bucket: current.bucket, objectKey: current.objectKey, mimeType: object.contentType,
          sizeBytes: BigInt(object.sizeBytes!), originalName: current.originalName,
        },
      });
      const changed = await tx.mediaUploadIntent.updateMany({
        where: { id: current.id, state: 'PENDING', mediaAssetId: null },
        data: { state: 'ATTACHED', mediaAssetId: created.id, lastErrorCode: null },
      });
      if (changed.count !== 1) throw new Error('Intent was already claimed');
      return created;
    }, { isolationLevel: 'Serializable' });
    return { intentId: intent.id, asset };
  } catch (error) {
    if (error instanceof NeonStorageError && error.code === 'INVALID_INPUT') throw new MediaUploadError(413, 'File is invalid or exceeds the size limit');
    if (uploaded) {
      const cleanupNow = now();
      await db.mediaUploadIntent.updateMany({
        where: { id: intent.id, state: 'PENDING', mediaAssetId: null },
        data: { expiresAt: cleanupNow, nextAttemptAt: cleanupNow, lastErrorCode: 'UPLOAD_ATTACH_FAILED' },
      }).catch(() => undefined);
      let cleanupQueued = true;
      try {
        const result = await processExpiredUploadIntents(db, storage, cleanupNow, 1);
        cleanupQueued = !result.some(item => item.status === 'cleaned' || item.status === 'active_reference_preserved');
      } catch { cleanupQueued = true; }
      throw new MediaUploadError(503, cleanupQueued
        ? 'Media upload could not be attached; cleanup failed and a retry is queued.'
        : 'Media upload could not be attached; the new object was removed.');
    }
    throw new MediaUploadError(502, 'Media upload could not be attached');
  }
}

/** Reserve a private staging object. The browser receives write access to this key only. */
export async function beginDirectMediaUpload(input: {
  kind: NeonAssetType; filename: string; sizeBytes: number; owner: Owner; slot?: number;
}, deps: { db?: typeof prisma; storage?: ReturnType<typeof createNeonObjectStorage>; now?: () => Date } = {}) {
  const db = deps.db ?? prisma;
  const storage = deps.storage ?? createNeonObjectStorage();
  const now = deps.now ?? (() => new Date());
  const identity = ownerForKind(input.kind, input.owner);
  const slot = input.slot ?? 0;
  if (!Object.hasOwn(kindMap, input.kind) || !identity || !Number.isInteger(slot) || slot < 0 || slot > 99 ||
      typeof input.filename !== 'string' || input.filename.length > 255 || !Number.isSafeInteger(input.sizeBytes) || input.sizeBytes < 1 ||
      input.sizeBytes > Math.min(storage.maxUploadBytes(input.kind), 5 * 1024 ** 3)) {
    throw new MediaUploadError(400, 'Invalid media owner, slot or file size');
  }
  const mimeType = storage.expectedContentType(input.kind, input.filename);
  if (!mimeType) throw new MediaUploadError(415, 'Unsupported file type');
  if (!await findOwner(db, identity.ownerType, identity.ownerId)) throw new MediaUploadError(404, 'Media owner not found');
  const objectKey = storage.reserveKey(input.kind, input.filename);
  const intent = await db.mediaUploadIntent.create({ data: {
    bucket: storage.bucket, objectKey, kind: kindMap[input.kind], ownerType: 'Direct' + identity.ownerType,
    ownerId: identity.ownerId, slot, originalName: input.filename, mimeType,
    state: 'PENDING', expiresAt: new Date(now().getTime() + 2 * 60 * 60 * 1000),
  }, select: { id: true } });
  // URL expires after one hour; orphan reconciliation starts after two hours, after all browser writes expire.
  return { intentId: intent.id, ...await storage.signedUploadUrl(objectKey) };
}

export async function completeDirectMediaUpload(intentId: string, replaceAssetId?: string, deps: {
  db?: typeof prisma; storage?: ReturnType<typeof createNeonObjectStorage>; now?: () => Date;
} = {}) {
  const db = deps.db ?? prisma;
  const storage = deps.storage ?? createNeonObjectStorage();
  const now = deps.now ?? (() => new Date());
  const source = await db.mediaUploadIntent.findUnique({ where: { id: intentId } });
  if (!source || source.state !== 'PENDING' || source.mediaAssetId || source.expiresAt <= now() ||
      source.bucket !== storage.bucket || !['DirectAnime', 'DirectSubtitle'].includes(source.ownerType)) {
    throw new MediaUploadError(409, 'Upload is unavailable or expired');
  }
  const kind = (Object.keys(kindMap) as NeonAssetType[]).find(value => kindMap[value] === source.kind);
  if (!kind || storage.expectedContentType(kind, source.originalName) !== source.mimeType) {
    throw new MediaUploadError(400, 'Invalid upload metadata');
  }
  const owner = source.ownerType === 'DirectAnime' ? { animeId: source.ownerId } : { subtitleId: source.ownerId };
  const staged = await storage.head(source.objectKey);
  if (!Number.isSafeInteger(staged.sizeBytes) || staged.sizeBytes! < 1 ||
      staged.sizeBytes! > Math.min(storage.maxUploadBytes(kind), 5 * 1024 ** 3) || staged.contentType !== source.mimeType) {
    throw new MediaUploadError(413, 'File is invalid or exceeds the size limit');
  }
  // Never publish the browser-writable key. Copy first, then validate the immutable destination.
  // Both staging and destination have persisted pending intents, so interrupted copies remain recoverable.
  return uploadMediaWithIntent({ kind, filename: source.originalName, owner, slot: source.slot, replaceAssetId, body: new Uint8Array() }, {
    db, now, storage: { ...storage,
      uploadAtKey: key => storage.copyUploaded(source.objectKey, key).then(() => key),
      head: key => storage.inspectUploaded(key),
    },
  });
}
