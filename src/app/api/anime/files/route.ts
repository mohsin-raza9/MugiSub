import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { databaseUnavailableResponse, isTransientDatabaseError } from '@/lib/database-errors';
import { publicAnimeWhere, publicSubtitleWhere, validPublicId } from '@/lib/public-catalogue';

// Keep the existing fileUrl contract while enforcing publication on every download.
function publicFile<T extends { id: string }>(subtitle: T) {
  return { ...subtitle, fileUrl: '/api/subtitles/download?subtitleId=' + encodeURIComponent(subtitle.id) };
}

function publicEpisode<T extends { subtitles: { id: string }[] }>(episode: T) {
  return { ...episode, subtitles: episode.subtitles.map(publicFile) };
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const animeId = searchParams.get('animeId');

    if (!validPublicId(animeId)) {
      return NextResponse.json({ error: 'Invalid animeId' }, { status: 400 });
    }

    const anime = await prisma.anime.findUnique({
      where: { id: animeId, ...publicAnimeWhere },
      select: {
        id: true,
        title: true,
        type: true,
        seasons: {
          orderBy: { number: 'asc' },
          select: {
            id: true,
            number: true,
            title: true,
            episodes: {
              where: { animeId },
              orderBy: { episodeNumber: 'asc' },
              select: {
                id: true,
                episodeNumber: true,
                title: true,
                airingDate: true,
                subtitles: {
                  where: publicSubtitleWhere,
                  select: {
                    id: true,
                    language: true,
                    languageName: true,
                    format: true,
                    versionLabel: true,
                    fileSizeKb: true,
                    isVerified: true,
                    downloads: true,
                  },
                },
              },
            },
          },
        },
        episodes: {
          orderBy: { episodeNumber: 'asc' },
          select: {
            id: true,
            episodeNumber: true,
            title: true,
            airingDate: true,
            seasonId: true,
            subtitles: {
              where: publicSubtitleWhere,
              select: {
                id: true,
                language: true,
                languageName: true,
                format: true,
                versionLabel: true,
                fileSizeKb: true,
                isVerified: true,
                downloads: true,
              },
            },
          },
        },
        subtitle: {
          where: { ...publicSubtitleWhere, episodeId: null },
          select: {
            id: true,
            language: true,
            languageName: true,
            format: true,
            versionLabel: true,
            fileSizeKb: true,
            isVerified: true,
            downloads: true,
          },
        },
      },
    });

    if (!anime) {
      return NextResponse.json({ error: 'Anime not found' }, { status: 404 });
    }

    const init = { headers: { 'Cache-Control': 'no-store' } };
    const type = anime.type; // TV, Movie, OVA, ONA, Special, Drama

    // Movie type: return direct subtitles attached to the anime (not to any episode)
    if (type === 'Movie') {
      return NextResponse.json({
        contentType: 'movie',
        data: {
          title: anime.title,
          subtitles: anime.subtitle.map(publicFile),
        },
      }, init);
    }

    const standaloneEpisodes = anime.episodes.filter((ep) => !ep.seasonId);

    // Preserve standalone episodes alongside season groups, without duplicating either.
    if (anime.seasons.length > 0) {
      return NextResponse.json({
        contentType: 'series',
        seasons: anime.seasons.map((season) => ({
          ...season,
          episodes: season.episodes.map(publicEpisode),
        })),
        episodes: standaloneEpisodes.map(publicEpisode),
      }, init);
    }

    // Drama, OVA, ONA, Special, or TV without seasons: flat episode list
    // Filter episodes that are NOT assigned to a season (standalone)

    return NextResponse.json({
      contentType: 'drama',
      episodes: standaloneEpisodes.map(publicEpisode),
    }, init);
  } catch (error) {
    if (isTransientDatabaseError(error)) return databaseUnavailableResponse();
    console.error('Failed to fetch anime files');
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
