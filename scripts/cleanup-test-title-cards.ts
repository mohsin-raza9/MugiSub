import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';

// Run manually with: node --experimental-strip-types scripts/cleanup-test-title-cards.ts
// This refuses to delete anything outside the exact fixture names and metadata below.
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
    const result = await prisma.$transaction(async (tx) => {
      const rows = await tx.anime.findMany({
        where: { title: { in: names } },
        select: { id: true, title: true, category: true, type: true, description: true, isPublished: true, image: true, releaseDate: true,
          _count: { select: { subtitle: true, seasons: true, episodes: true, reviews: true, mediaAssets: true, characters: true, tags: true, newsAnimes: true } } },
      });
      for (const row of rows) {
        const expected = definitions.find(({ title }) => title === row.title);
        const year = row.releaseDate ? new Date(row.releaseDate).getUTCFullYear() : null;
        const noRelations = Object.values(row._count).every((count) => count === 0);
        if (!row.title.startsWith('[TEST]') || !expected || row.category !== expected.category || row.type !== expected.type ||
            row.description !== expected.description || !row.isPublished || row.image !== null || year !== expected.year || !noRelations) {
          throw new Error('Cleanup stopped because a matching title has changed metadata or linked records. Nothing was deleted.');
        }
      }
      if (!rows.length) return 0;
      const removed = await tx.anime.deleteMany({ where: { id: { in: rows.map(({ id }) => id) }, title: { in: names } } });
      if (removed.count !== rows.length) throw new Error('Cleanup count mismatch; transaction rolled back.');
      return removed.count;
    }, { isolationLevel: 'Serializable' });
    console.log(`Removed ${result} matching test title record(s).`);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Test title cleanup failed.');
  process.exitCode = 1;
});
