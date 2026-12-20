import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { publicSubtitleWhere } from '@/lib/public-catalogue';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const subtitleId = searchParams.get('subtitleId');

    if (!subtitleId) {
      return new Response('subtitleId is required', { status: 400 });
    }

    const subtitle = await prisma.subtitle.findUnique({
      where: { id: subtitleId, ...publicSubtitleWhere },
      include: {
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

    // Fetch the file contents from the URL (Cloudinary)
    const url = new URL(subtitle.fileUrl);
    if (url.origin !== 'https://res.cloudinary.com' || url.username || url.password) {
      return new Response('Invalid storage location', { status: 502 });
    }
    const delivery = url.pathname.includes('/raw/authenticated/')
      ? (await import('@/lib/subtitle-storage')).subtitleDeliveryUrl(subtitle.fileUrl)
      : subtitle.fileUrl;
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
    const { subtitleId } = body;

    if (!subtitleId) {
      return NextResponse.json({ error: 'subtitleId is required' }, { status: 400 });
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

