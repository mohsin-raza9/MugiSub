import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdminRole } from '@/lib/server-auth';
import { beginDirectMediaUpload, completeDirectMediaUpload, MediaUploadError } from '@/lib/media-upload-intents';

const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const bodySchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('start'), kind: z.enum(['subtitles', 'posters', 'banners', 'thumbnails', 'trailers']),
    filename: z.string().min(1).max(255), sizeBytes: z.number().int().positive().safe(), ownerId: id,
    slot: z.number().int().min(0).max(99).default(0) }),
  z.strictObject({ action: z.literal('complete'), intentId: id, replaceAssetId: id.optional() }),
]);
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function POST(req: Request) {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;
  if (req.headers.get('content-type')?.split(';')[0] !== 'application/json') return json({ error: 'Expected upload metadata' }, 400);
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: 'Invalid upload metadata' }, 400);
  try {
    const input = parsed.data;
    if (input.action === 'start') {
      const owner = input.kind === 'subtitles' ? { subtitleId: input.ownerId } : { animeId: input.ownerId };
      return json(await beginDirectMediaUpload({ ...input, owner }), 201);
    }
    const { asset } = await completeDirectMediaUpload(input.intentId, input.replaceAssetId);
    const url = asset.kind === 'SUBTITLE'
      ? '/api/subtitles/download?' + new URLSearchParams({ subtitleId: asset.subtitleId! })
      : '/api/media?' + new URLSearchParams({ animeId: asset.animeId!, kind: asset.kind, slot: String(asset.slot) });
    return json({ asset: { id: asset.id, url } }, 201);
  } catch (error) {
    if (error instanceof MediaUploadError) return json({ error: error.message }, error.status);
    return json({ error: 'Upload could not be completed. Check the record before retrying.' }, 503);
  }
}
