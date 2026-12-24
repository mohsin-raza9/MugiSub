import { deleteFromCloudinary } from '@/utils/upload';

export type MediaCleanupReference = { url?: string | null; publicId?: string | null; assetId?: string | null };
type Deps = {
  retireNeon?: (assetId: string) => Promise<void>;
  deleteCloudinary?: (publicId: string) => Promise<unknown>;
};

export function isCloudinaryMediaUrl(value: string | null | undefined) {
  try { return new URL(value || '').hostname.toLowerCase() === 'res.cloudinary.com'; }
  catch { return false; }
}

async function retireNeonAsset(assetId: string) {
  const response = await fetch('/api/admin/media/' + encodeURIComponent(assetId) + '/retire', { method: 'POST' });
  if (!response.ok) throw new Error('Could not queue Neon media cleanup');
}

export async function cleanupAdminMediaReference(reference: MediaCleanupReference, deps: Deps = {}) {
  if (reference.assetId) {
    await (deps.retireNeon ?? retireNeonAsset)(reference.assetId);
    return 'NEON' as const;
  }
  if (reference.publicId && isCloudinaryMediaUrl(reference.url)) {
    await (deps.deleteCloudinary ?? deleteFromCloudinary)(reference.publicId);
    return 'CLOUDINARY' as const;
  }
  return 'PRESERVED' as const;
}
