import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { publicSubtitleWhere, validPublicId } from '@/lib/public-catalogue';
import { subtitleDeliveryUrl } from '@/lib/subtitle-storage';
import { resolveMediaUrl, MediaDeliveryError } from '@/lib/media-delivery';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const subtitleId = searchParams.get('subtitleId');

    if (!validPublicId(subtitleId)) {
      return new Response('Invalid subtitleId', { status: 400 });
    }

    const subtitle = await prisma.subtitle.findUnique({
      where: { id: subtitleId, ...publicSubtitleWhere },
      include: {
        mediaAssets: { where: { kind: 'SUBTITLE', retiredAt: null }, select: { provider: true, kind: true, bucket: true, objectKey: true, legacyUrl: true, retiredAt: true }, take: 1 },
        anime: true,
        episode: {
          include: {
            anime: true,
          },
        },
      },
    });

    if (!subtitle) {
      return new Response('Subtitle not found', { status: 404 });
    }

    // Determine safe filename
    let animeTitle = '';
    let detail = '';

    if (subtitle.episode) {
      animeTitle = subtitle.episode.anime.title;
      detail = `EP${String(subtitle.episode.episodeNumber).padStart(2, '0')}`;
      if (subtitle.episode.title) {
        detail += ` - ${subtitle.episode.title}`;
      }
    } else if (subtitle.anime) {
      animeTitle = subtitle.anime.title;
      detail = 'Movie';
    } else {
      animeTitle = 'Subtitle';
      detail = subtitle.id;
    }

    const format = subtitle.format || 'SRT';
    const lang = subtitle.languageName || subtitle.language || 'English';
    const rawFileName = `${animeTitle} [${detail}] [${lang}].${format.toLowerCase()}`;
    const cleanFileName = rawFileName.replace(/[/\\?%*:|"<>\r\n]/g, '_');
    const encodedFileName = encodeURIComponent(cleanFileName);

    const asset = subtitle.mediaAssets?.[0];
    if (asset?.provider === 'EXTERNAL') return new Response('Invalid storage location', { status: 502 });
    let stored: string | null;
    try { stored = await resolveMediaUrl(asset, subtitle.fileUrl); }
    catch (error) {
      if (error instanceof MediaDeliveryError) return new Response('Invalid storage location', { status: 502 });
      throw error;
    }
    if (!stored) return new Response('File not found', { status: 404 });
    let delivery = stored;
    if (!asset || asset.provider === 'CLOUDINARY') {
      const url = new URL(stored);
      if (url.origin !== 'https://res.cloudinary.com' || url.username || url.password) {
        return new Response('Invalid storage location', { status: 502 });
      }
      delivery = url.pathname.includes('/raw/authenticated/')
        ? subtitleDeliveryUrl(stored)
        : stored;
    }
    const fileRes = await fetch(delivery, { redirect: 'error', cache: 'no-store' });
    if (!fileRes.ok) {
      return new Response('Failed to retrieve file from storage provider', { status: 502 });
    }

    const fileBuffer = await fileRes.arrayBuffer();

    return new Response(fileBuffer, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Cache-Control': 'no-store',
        'Content-Disposition': `attachment; filename="${cleanFileName.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodedFileName}`,
      },
    });
  } catch {
    console.error('Failed to download subtitle file');
    return new Response('Internal server error', { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const subtitleId = body?.subtitleId;

    if (!validPublicId(subtitleId)) {
      return NextResponse.json({ error: 'Invalid subtitleId' }, { status: 400 });
    }

    const [updatedSubtitle] = await prisma.subtitle.updateManyAndReturn({
      where: { id: subtitleId, ...publicSubtitleWhere },
      data: {
        downloads: {
          increment: 1,
        },
      },
    });

    if (!updatedSubtitle) {
      return NextResponse.json({ error: 'Subtitle not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, downloads: updatedSubtitle.downloads });
  } catch (error) {
    console.error('Failed to increment download count:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

