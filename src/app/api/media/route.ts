import { prisma } from '@/lib/prisma';
import { resolveMediaUrl, titleMediaKind, MediaDeliveryError } from '@/lib/media-delivery';
import { publicAnimeWhere, validPublicId } from '@/lib/public-catalogue';

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const animeId = params.get('animeId');
  const kind = params.get('kind');
  const rawSlot = params.get('slot') ?? '0';
  if (!validPublicId(animeId) || !titleMediaKind(kind) || !/^(0|[1-9][0-9]?)$/.test(rawSlot)) {
    return new Response('Invalid media request', { status: 400 });
  }
  const slot = Number(rawSlot);
  try {
    const anime = await prisma.anime.findUnique({
      where: { id: animeId, ...publicAnimeWhere },
      select: {
        image: true,
        mediaAssets: {
          where: { kind, slot, retiredAt: null },
          select: { provider: true, kind: true, bucket: true, objectKey: true, legacyUrl: true, retiredAt: true },
          take: 1,
        },
      },
    });
    if (!anime) return new Response('Media not found', { status: 404 });
    const fallback = kind === 'POSTER' && slot === 0 ? anime.image : null;
    const url = await resolveMediaUrl(anime.mediaAssets[0], fallback);
    if (!url) return new Response('Media not found', { status: 404 });
    return new Response(null, {
      status: 307,
      headers: { Location: url, 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' },
    });
  } catch (error) {
    if (error instanceof MediaDeliveryError) return new Response('Media unavailable', { status: 502 });
    return new Response('Internal server error', { status: 500 });
  }
}
