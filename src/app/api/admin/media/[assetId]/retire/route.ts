import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { lockMediaObject } from '@/lib/media-object-lock';
import { requireAdminRole } from '@/lib/server-auth';

type Context = { params: Promise<{ assetId: string }> };
export async function POST(_request: Request, { params }: Context) {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;
  const { assetId } = await params;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(assetId)) return NextResponse.json({ error: 'Invalid media asset ID' }, { status: 400 });
  try {
    const result = await prisma.$transaction(async tx => {
      const initial = await tx.mediaAsset.findUnique({ where: { id: assetId } });
      if (!initial) return { status: 'not_found' as const };
      if (initial.provider !== 'NEON' || !initial.bucket || !initial.objectKey) return { status: 'unsupported_provider' as const };
      await lockMediaObject(tx, initial.bucket, initial.objectKey);
      const current = await tx.mediaAsset.findUnique({ where: { id: assetId } });
      if (!current || current.provider !== 'NEON' || current.bucket !== initial.bucket || current.objectKey !== initial.objectKey) return { status: 'changed' as const };
      if (!current.retiredAt) await tx.mediaAsset.updateMany({ where: { id: assetId, provider: 'NEON', retiredAt: null }, data: { retiredAt: new Date() } });
      await tx.mediaObjectCleanup.upsert({
        where: { mediaAssetId: assetId },
        create: { mediaAssetId: assetId, nextAttemptAt: new Date() },
        update: {},
      });
      return { status: 'queued' as const };
    }, { isolationLevel: 'Serializable' });
    if (result.status === 'not_found') return NextResponse.json({ error: 'Media asset not found' }, { status: 404 });
    if (result.status === 'unsupported_provider') return NextResponse.json({ error: 'Only Neon media can be retired here' }, { status: 409 });
    if (result.status === 'changed') return NextResponse.json({ error: 'Media asset changed; retry the operation' }, { status: 409 });
    return NextResponse.json({ success: true, cleanup: 'queued' }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return NextResponse.json({ error: 'Could not queue Neon media cleanup' }, { status: 500 });
  }
}
