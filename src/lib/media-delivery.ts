import type { MediaKind, StorageProvider } from '@prisma/client';
import { createNeonObjectStorage } from '@/lib/neon-object-storage';

export type DeliveryAsset = {
  provider: StorageProvider;
  kind: MediaKind;
  bucket: string | null;
  objectKey: string | null;
  legacyUrl: string | null;
  retiredAt: Date | null;
};
export class MediaDeliveryError extends Error {
  constructor() { super('Media is unavailable'); this.name = 'MediaDeliveryError'; }
}
const kinds = ['POSTER', 'BANNER', 'THUMBNAIL', 'TRAILER'] as const;
export type TitleMediaKind = typeof kinds[number];
export function titleMediaKind(value: string | null): value is TitleMediaKind {
  return kinds.some((kind) => kind === value);
}
export function publicTitleMediaUrl(animeId: string, kind: TitleMediaKind, slot = 0) {
  return '/api/media?' + new URLSearchParams({ animeId, kind, slot: String(slot) });
}
function safeLegacyUrl(stored: string | null) {
  try {
    const url = new URL(stored || '');
    if (url.protocol !== 'https:' || url.username || url.password || url.hash) throw new Error();
    return url.toString();
  } catch { throw new MediaDeliveryError(); }
}
export async function resolveMediaUrl(
  asset: DeliveryAsset | null | undefined,
  fallback: string | null | undefined,
  storageFactory = createNeonObjectStorage,
): Promise<string | null> {
  if (!asset) return fallback ? safeLegacyUrl(fallback) : null;
  if (asset.retiredAt) throw new MediaDeliveryError();
  if (asset.provider === 'CLOUDINARY' || asset.provider === 'EXTERNAL') return safeLegacyUrl(asset.legacyUrl);
  if (asset.provider !== 'NEON' || !asset.objectKey || !asset.bucket) throw new MediaDeliveryError();
  try {
    const storage = storageFactory();
    if (storage.bucket !== asset.bucket) throw new MediaDeliveryError();
    return await storage.signedReadUrl(asset.objectKey, 300);
  } catch { throw new MediaDeliveryError(); }
}
