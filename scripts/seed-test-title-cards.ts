import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';

dotenv.config({ path: '.env', quiet: true });

const TEST_HOST = 'ep-divine-salad-aoivrbls.c-2.ap-southeast-1.aws.neon.tech';
const definitions = [
  { title: '[TEST] Avengers: Doomsday', category: 'Movies', type: 'Movie', year: 2026, description: 'Test movie title for catalogue card verification.' },
  { title: '[TEST] Demo Anime', category: 'Anime', type: 'TV', year: 2025, description: 'Test anime title for catalogue card verification.' },
  { title: '[TEST] Demo Drama', category: 'Dramas', type: 'Drama', year: 2024, description: 'Test drama title for catalogue card verification.' },
  { title: '[TEST] Demo TV Series', category: 'Series', type: 'TV', year: 2025, description: 'Test TV series title for catalogue card verification.' },
] as const;

function verifiedTestingUrl() {
  const value = process.env.DATABASE_URL;
  if (!value) throw new Error('DATABASE_URL is missing; no database connection attempted.');
  let host: string;
  try { host = new URL(value).hostname.toLowerCase(); }
  catch { throw new Error('DATABASE_URL is malformed; no database connection attempted.'); }
  if (host !== TEST_HOST) throw new Error('Database host does not match the confirmed testing endpoint; no database connection attempted.');
  return value;
}

async function main() {
  const connectionString = verifiedTestingUrl();
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 30_000 });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  try {
    const names = definitions.map(({ title }) => title);
    const existing = await prisma.anime.findMany({
      where: { title: { in: names } },
      select: { id: true, title: true, category: true, type: true, description: true, isPublished: true, releaseDate: true,
        _count: { select: { subtitle: true, seasons: true, episodes: true, reviews: true, mediaAssets: true } } },
    });
    for (const item of existing) {
      if (!item.title.startsWith('[TEST]')) throw new Error('A target title name is occupied by a non-test record; no records were changed.');
      const expected = definitions.find(({ title }) => title === item.title);
      if (!expected) throw new Error('An unexpected [TEST] title matches the target set; no records were changed.');
      const year = item.releaseDate ? new Date(item.releaseDate).getUTCFullYear() : null;
      const noRelations = Object.values(item._count).every((count) => count === 0);
      if (item.category !== expected.category || item.type !== expected.type || item.description !== expected.description ||
          !item.isPublished || year !== expected.year || !noRelations) {
        throw new Error(`Existing ${item.title} record does not match the fixture definition or has linked records; no records were changed.`);
      }
    }
    const existingNames = new Set(existing.map(({ title }) => title));
    const missing = definitions.filter(({ title }) => !existingNames.has(title));
    if (missing.length) {
      await prisma.$transaction(missing.map((item) => prisma.anime.create({
        data: {
          title: item.title,
          category: item.category as 'Movies' | 'Anime' | 'Dramas' | 'Series',
          type: item.type as 'Movie' | 'TV' | 'Drama',
          status: 'Finished',
          description: item.description,
          releaseDate: new Date(Date.UTC(item.year, 0, 1)),
          isPublished: true,
        },
        select: { id: true },
      })));
    }
    const final = await prisma.anime.findMany({ where: { title: { in: names } }, select: {
      title: true, category: true, type: true, description: true, isPublished: true, releaseDate: true,
      _count: { select: { subtitle: true, seasons: true, episodes: true, reviews: true, mediaAssets: true } },
    } });
    if (final.length !== definitions.length || final.some((item) => {
      const expected = definitions.find(({ title }) => title === item.title);
      return !expected || item.category !== expected.category || item.type !== expected.type || item.description !== expected.description ||
        !item.isPublished || new Date(item.releaseDate ?? 0).getUTCFullYear() !== expected.year ||
        Object.values(item._count).some((count) => count !== 0);
    })) throw new Error('Post-create verification failed.');
    for (const item of definitions) console.log(`${existingNames.has(item.title) ? 'Already present' : 'Created'}: ${item.title}`);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Test title fixture operation failed.');
  process.exitCode = 1;
});
