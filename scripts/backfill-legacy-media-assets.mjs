import "dotenv/config";
import { isIP } from "node:net";
import { pathToFileURL } from "node:url";

const cloud = /^[A-Za-z0-9_-]+$/;
const mediaPath = /^\/([A-Za-z0-9_-]+)\/image\/upload\/(?:[A-Za-z0-9_.,-]+\/)*[A-Za-z0-9_-]+\.(?:jpe?g|png|webp|avif)$/i;
const subtitlePath = /^\/([A-Za-z0-9_-]+)\/raw\/(?:upload|authenticated)\/(?:v\d+\/)?(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(?:srt|ass|vtt)$/i;
const suffixes = {
  POSTER: /\.(?:jpe?g|png|webp|avif)$/i,
  SUBTITLE: /\.(?:srt|ass|vtt)$/i,
};

export function classifyLegacyMediaUrl(value, kind) {
  if (typeof value !== "string" || !value.trim()) return { reason: "missing-url" };
  let url;
  try { url = new URL(value); } catch { return { reason: "invalid-url" }; }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash ||
      url.search || !url.hostname.includes(".") || isIP(url.hostname) ||
      url.hostname === "localhost" || url.hostname.endsWith(".local")) {
    return { reason: "unsupported-url-components" };
  }
  const pattern = kind === "POSTER" ? mediaPath : kind === "SUBTITLE" ? subtitlePath : null;
  if (!pattern) return { reason: "unsupported-kind" };
  if (url.hostname === "res.cloudinary.com") {
    const match = pattern.exec(url.pathname);
    return match && cloud.test(match[1])
      ? { provider: "CLOUDINARY", legacyUrl: value }
      : { reason: "unrecognized-cloudinary-path" };
  }
  // External references are inventoried only. Future delivery must not fetch arbitrary hosts.
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname) ||
      !suffixes[kind].test(url.pathname)) return { reason: "unrecognized-external-url" };
  return { provider: "EXTERNAL", legacyUrl: value };
}

async function* sourceRows(db, model, field) {
  let cursor;
  for (;;) {
    const rows = await db[model].findMany({
      take: 200,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      orderBy: { id: "asc" },
      select: { id: true, [field]: true },
    });
    if (!rows.length) break;
    yield* rows;
    cursor = rows.at(-1).id;
  }
}

async function register(db, source, row, classification) {
  const owner = source === "anime" ? { animeId: row.id } : { subtitleId: row.id };
  const field = source === "anime" ? "image" : "fileUrl";
  const kind = source === "anime" ? "POSTER" : "SUBTITLE";
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await db.$transaction(async (tx) => {
        const current = await tx[source].findUnique({ where: { id: row.id }, select: { [field]: true } });
        if (!current || current[field] !== row[field]) return "source-changed";
        const existing = await tx.mediaAsset.findFirst({ where: { ...owner, kind, retiredAt: null } });
        if (existing) return "existing-asset";
        await tx.mediaAsset.create({
          data: { ...owner, kind, slot: 0, provider: classification.provider, legacyUrl: classification.legacyUrl },
        });
        return "created";
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (error?.code === "P2034" && attempt < 2) continue;
      if (error?.code === "P2002") {
        const existing = await db.mediaAsset.findFirst({ where: { ...owner, kind, retiredAt: null } });
        if (existing) return "existing-asset";
      }
      throw error;
    }
  }
}

export async function backfillLegacyMediaAssets({ db, apply = false, report = () => {} }) {
  const summary = { scanned: 0, eligible: 0, wouldCreate: 0, created: 0, skipped: 0, unresolved: 0 };
  for (const [source, field, kind] of [["anime", "image", "POSTER"], ["subtitle", "fileUrl", "SUBTITLE"]]) {
    for await (const row of sourceRows(db, source, field)) {
      summary.scanned++;
      if (!row[field]) { summary.skipped++; continue; }
      const classification = classifyLegacyMediaUrl(row[field], kind);
      if (!classification.provider) {
        summary.unresolved++;
        report({ source, id: row.id, reason: classification.reason });
        continue;
      }
      summary.eligible++;
      if (!apply) {
        const owner = source === "anime" ? { animeId: row.id } : { subtitleId: row.id };
        const existing = await db.mediaAsset.findFirst({ where: { ...owner, kind, retiredAt: null } });
        if (existing) summary.skipped++;
        else summary.wouldCreate++;
        continue;
      }
      const outcome = await register(db, source, row, classification);
      if (outcome === "created") summary.created++;
      else summary.skipped++;
    }
  }
  return summary;
}

async function main() {
  const args = process.argv.slice(2);
  const hostFlag = args.indexOf("--expected-database-host");
  const expected = hostFlag >= 0 ? args[hostFlag + 1] : undefined;
  if (args.some((arg, index) => !["--apply", "--ack-db-write", "--expected-database-host"].includes(arg) &&
      index !== hostFlag + 1) || (hostFlag >= 0 && (!expected || expected.startsWith("--")))) {
    throw new Error("Invalid arguments");
  }
  const apply = args.includes("--apply");
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing");
  if (apply) {
    let actual;
    try { actual = new URL(process.env.DATABASE_URL).hostname; } catch { throw new Error("Invalid database target"); }
    if (!args.includes("--ack-db-write") || !expected || expected !== actual) {
      throw new Error("Apply requires an acknowledged, matching database host");
    }
  }
  const [{ PrismaClient }, { PrismaPg }, { Pool }] = await Promise.all([
    import("@prisma/client"), import("@prisma/adapter-pg"), import("pg"),
  ]);
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = new PrismaClient({ adapter: new PrismaPg(pool) });
  try {
    const summary = await backfillLegacyMediaAssets({
      db, apply, report: (item) => process.stdout.write(JSON.stringify({ review: item }) + "\n"),
    });
    process.stdout.write(JSON.stringify({ mode: apply ? "apply" : "dry-run", ...summary }) + "\n");
    if (summary.unresolved) process.exitCode = 2;
  } finally { await db.$disconnect(); await pool.end(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {
    process.stderr.write("Legacy media backfill stopped; inspect configuration and database state.\n");
    process.exitCode = 1;
  });
}
