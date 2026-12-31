import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { loginSeries, loginWindow, subtitleCategory, subtitleOwnerCategoryWhere, type AnalyticsRange, type SubtitleCategory } from '@/lib/admin-analytics';
import { publicSubtitleWhere } from '@/lib/public-catalogue';
import { prisma } from '@/lib/prisma';
import { requireAdminRole } from '@/lib/server-auth';
import { databaseUnavailableResponse, isTransientDatabaseError } from '@/lib/database-errors';

export const dynamic = 'force-dynamic';

const categories: SubtitleCategory[] = ['Movie', 'TV Series', 'Drama', 'Anime'];
const responseInit = { headers: { 'Cache-Control': 'private, no-store' } };

function periodComparison(current: number, previous: number) {
  return {
    current,
    previous,
    changePercent: previous === 0 ? (current === 0 ? 0 : null) : ((current - previous) / previous) * 100,
  };
}

export async function GET(req: Request) {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;

  const requestedRange = new URL(req.url).searchParams.get('range') ?? 'daily';
  if (!['daily', 'weekly', 'monthly', '7d', '30d', '90d'].includes(requestedRange)) {
    return NextResponse.json({ error: 'Invalid analytics range' }, { status: 400, headers: responseInit.headers });
  }
  const range = requestedRange as AnalyticsRange;
  const { start, end, previousStart } = loginWindow(range, new Date());

  try {
    const subtitleWhere: Prisma.SubtitleWhereInput = {
      AND: [publicSubtitleWhere, { isPublished: true }],
    };
    const [totalUsers, totalLoginEvents, loginEvents, currentNewUsers, previousNewUsers, publishedSubtitles, ...categoryCounts] = await Promise.all([
      prisma.user.count(),
      prisma.auditLog.count({ where: { action: 'AUTH_LOGIN_SUCCESS' } }),
      prisma.auditLog.findMany({
        where: {
          action: 'AUTH_LOGIN_SUCCESS',
          createdAt: { gte: previousStart, lt: end },
        },
        select: { userId: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.user.count({ where: { createdAt: { gte: start, lt: end } } }),
      prisma.user.count({ where: { createdAt: { gte: previousStart, lt: start } } }),
      prisma.subtitle.count({ where: subtitleWhere }),
      ...categories.map((category) => prisma.subtitle.count({
        where: {
          AND: [subtitleWhere, subtitleOwnerCategoryWhere(category)],
        },
      })),
    ]);

    const series = loginSeries(range, loginEvents, start, end, previousStart);
    const categoryTotals = Object.fromEntries(categories.map((category, index) => [category, categoryCounts[index]]));
    const classified = Object.values(categoryTotals).reduce((sum, value) => sum + Number(value), 0);
    const recentRows = await prisma.subtitle.findMany({
      where: subtitleWhere,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: 8,
      select: {
        id: true,
        language: true,
        languageName: true,
        createdAt: true,
        isPublished: true,
        anime: { select: { title: true, category: true, type: true } },
        episode: { select: { title: true, anime: { select: { title: true, category: true, type: true } } } },
      },
    });
    const recentUploads = recentRows.map((subtitle) => {
      const title = subtitle.anime ?? subtitle.episode?.anime;
      const category = title ? subtitleCategory(title) : null;
      return {
        id: subtitle.id,
        name: title
          ? [title.title, subtitle.episode?.title].filter(Boolean).join(' — ')
          : 'Title unavailable',
        category: category ?? 'Unmapped',
        language: subtitle.languageName || subtitle.language,
        createdAt: subtitle.createdAt,
        status: subtitle.isPublished ? 'Published' : 'Unpublished',
      };
    });

    return NextResponse.json({
      range,
      totalUsers,
      totalLoginEvents,
      logins: {
        buckets: series.buckets,
        current: periodComparison(series.currentEvents, series.previousEvents),
        uniqueUsers: periodComparison(series.uniqueUsers, series.previousUniqueUsers),
      },
      newUsers: periodComparison(currentNewUsers, previousNewUsers),
      publishedSubtitles: {
        total: publishedSubtitles,
        categories: categoryTotals,
        unmapped: Math.max(0, publishedSubtitles - classified),
      },
      recentUploads,
      trackingNote: 'Login events are recorded when Better Auth creates a session. Tracking is best effort and has no historical backfill.',
    }, responseInit);
  } catch (error) {
    if (isTransientDatabaseError(error)) {
      console.error('Failed to load admin analytics: database temporarily unavailable');
      return databaseUnavailableResponse();
    }
    console.error('Failed to load admin analytics');
    return NextResponse.json({ error: 'Analytics are temporarily unavailable' }, { status: 500, headers: responseInit.headers });
  }
}
