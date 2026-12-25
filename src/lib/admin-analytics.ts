import type { AnimeType, Prisma } from '@prisma/client';

export type SubtitleCategory = 'Movie' | 'TV Series' | 'Drama' | 'Anime';

type TitleCategorySource = {
  category: string | null;
  type: AnimeType;
};

export function subtitleCategory(title: TitleCategorySource): SubtitleCategory | null {
  if (title.category === 'Movies') return 'Movie';
  if (title.category === 'Series') return 'TV Series';
  if (title.category === 'Dramas') return 'Drama';
  if (title.category === 'Anime') return 'Anime';

  if (title.type === 'Movie') return 'Movie';
  if (title.type === 'TV') return 'TV Series';
  if (title.type === 'Drama') return 'Drama';
  if (title.type === 'OVA' || title.type === 'ONA' || title.type === 'Special') return 'Anime';
  return null;
}

export function titleForCategory(category: SubtitleCategory): Prisma.AnimeWhereInput {
  const explicit = {
    Movie: 'Movies',
    'TV Series': 'Series',
    Drama: 'Dramas',
    Anime: 'Anime',
  } as const;
  const fallbackTypes: Record<SubtitleCategory, AnimeType[]> = {
    Movie: ['Movie'],
    'TV Series': ['TV'],
    Drama: ['Drama'],
    Anime: ['OVA', 'ONA', 'Special'],
  };

  return {
    OR: [
      { category: explicit[category] },
      { category: null, type: { in: fallbackTypes[category] } },
    ],
  };
}

export function subtitleOwnerCategoryWhere(category: SubtitleCategory): Prisma.SubtitleWhereInput {
  const titleWhere = titleForCategory(category);
  return {
    OR: [
      { anime: titleWhere },
      { animeId: null, episode: { anime: titleWhere } },
    ],
  };
}

export type AnalyticsRange = 'daily' | 'weekly' | 'monthly' | '7d' | '30d' | '90d';

export type LoginEvent = { userId: string | null; createdAt: Date };
export type LoginBucket = { key: string; label: string; count: number; uniqueUsers: number };

const DAY_MS = 24 * 60 * 60 * 1000;
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS);

function monthStart(date: Date, offset: number) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1));
}

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function makeBuckets(range: AnalyticsRange, start: Date, count: number): LoginBucket[] {
  return Array.from({ length: count }, (_, index) => {
    const date = range === 'monthly'
      ? monthStart(start, index)
      : range === 'weekly'
        ? addDays(start, index * 7)
        : addDays(start, index);
    const key = range === 'monthly'
      ? `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
      : dateKey(date);
    const label = range === 'monthly'
      ? new Intl.DateTimeFormat('en', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(date)
      : new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(date);
    return { key, label, count: 0, uniqueUsers: 0 };
  });
}

function bucketKey(range: AnalyticsRange, date: Date) {
  if (range === 'monthly') return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  if (range === 'weekly') {
    const monday = addDays(date, -((date.getUTCDay() + 6) % 7));
    return dateKey(monday);
  }
  return dateKey(date);
}

export function loginSeries(range: AnalyticsRange, rows: LoginEvent[], start: Date, end: Date, previousStart: Date) {
  const isCustomDaily = range === '7d' || range === '30d' || range === '90d';
  const bucketRange: AnalyticsRange = isCustomDaily ? 'daily' : range;
  const count = range === '7d' ? 7 : range === '30d' || range === 'daily' ? 30 : range === '90d' ? 90 : 12;
  const buckets = makeBuckets(bucketRange, start, count);
  const byKey = new Map(buckets.map((bucket) => [bucket.key, bucket]));
  const usersByKey = new Map<string, Set<string>>();
  const currentUsers = new Set<string>();
  const previousUsers = new Set<string>();
  let currentEvents = 0;
  let previousEvents = 0;

  for (const row of rows) {
    if (row.createdAt >= start && row.createdAt < end) {
      currentEvents += 1;
      if (row.userId) currentUsers.add(row.userId);
      const bucket = byKey.get(bucketKey(bucketRange, row.createdAt));
      if (bucket) {
        bucket.count += 1;
        if (row.userId) {
          const users = usersByKey.get(bucket.key) ?? new Set<string>();
          users.add(row.userId);
          usersByKey.set(bucket.key, users);
        }
      }
    } else if (row.createdAt >= previousStart && row.createdAt < start) {
      previousEvents += 1;
      if (row.userId) previousUsers.add(row.userId);
    }
  }

  for (const bucket of buckets) bucket.uniqueUsers = usersByKey.get(bucket.key)?.size ?? 0;

  return {
    buckets,
    currentEvents,
    previousEvents,
    uniqueUsers: currentUsers.size,
    previousUniqueUsers: previousUsers.size,
  };
}

export function loginWindow(range: AnalyticsRange, now: Date) {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (range === '7d' || range === '30d' || range === '90d') {
    const days = Number.parseInt(range, 10);
    const start = addDays(today, -(days - 1));
    return { start, end: addDays(today, 1), previousStart: addDays(start, -days) };
  }
  if (range === 'daily') {
    const start = addDays(today, -29);
    return { start, end: addDays(today, 1), previousStart: addDays(start, -30) };
  }
  if (range === 'weekly') {
    const monday = addDays(today, -((today.getUTCDay() + 6) % 7));
    const start = addDays(monday, -77);
    return { start, end: addDays(monday, 7), previousStart: addDays(start, -84) };
  }
  const start = monthStart(today, -11);
  const end = monthStart(today, 1);
  return { start, end, previousStart: monthStart(start, -12) };
}
