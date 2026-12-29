import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const sessionHeader = new Headers({ cookie: "test-session" });

function loadAdminRoutes(role, { banned = false, impersonated = false, failSession = false, storageFetch, failAuditAt = 0, titleType = "TV", duplicateSubtitle = false, episodeAnimeId = "record-1", failSubtitleUpdate = false } = {}) {
  const writes = [];
  const audits = [];
  const calls = [];
  let userQuery;
  const catalogueRecord = { id: "record-1", animeId: "record-1", role: "User", banned: false };
  let userRecord = { ...catalogueRecord };
  let transactionActive = false;
  let auditAttempts = 0;
  const model = (table) => ({
    findMany: async (args) => { calls.push(table); if (table === "user") userQuery = args; return []; },
    findUnique: async ({ where }) => {
      calls.push(table);
      if (table === "user" && where.id === "actor-1") return { role, banned };
      if (table === "subtitle") return { ...catalogueRecord, isPublished: false, episode: null, mediaAssets: [] };
      if (table === "anime") return { ...catalogueRecord, type: titleType, isPublished: false, _count: { seasons: 0, episodes: 0 }, mediaAssets: [] };
      if (table === "season") return { ...catalogueRecord, anime: { type: titleType }, episodes: [] };
      if (table === "episode") return { ...catalogueRecord, animeId: episodeAnimeId };
      return table === "user" ? userRecord : { ...catalogueRecord, mediaAssets: [] };
    },
    findFirst: async () => duplicateSubtitle ? { id: "existing-subtitle" } : null,
    count: async () => { calls.push(table); return 0; },
    create: async ({ data }) => {
      calls.push(table);
      if (table === "auditLog") {
        assert.equal(transactionActive, true, "audit write must use the mutation transaction");
        if (++auditAttempts === failAuditAt) throw new Error("Mock audit storage failure");
        audits.push(data);
      } else writes.push(data);
      return catalogueRecord;
    },
    update: async ({ data }) => {
      calls.push(table);
      if (table === "subtitle" && failSubtitleUpdate) throw new Error("Mock database transaction failure");
      writes.push(data);
      const updated = { ...(table === "user" ? userRecord : catalogueRecord), ...Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)) };
      if (table === "user") userRecord = updated;
      return updated;
    },
    deleteMany: async ({ where }) => { calls.push(table); writes.push(where); return { count: 1 }; },
    delete: async () => { calls.push(table); writes.push(null); return catalogueRecord; },
    upsert: async ({ create, update }) => { calls.push(table); writes.push({ create, update }); return catalogueRecord; },
  });
  const prisma = Object.fromEntries(["anime", "season", "episode", "subtitle", "user", "auditLog", "mediaAsset", "mediaObjectCleanup"].map((table) => [table, model(table)]));
  prisma.$transaction = async (operation) => {
    const previousUser = { ...userRecord };
    const previousAudits = audits.length;
    transactionActive = true;
    try { return await operation(prisma); }
    catch (error) {
      userRecord = previousUser;
      audits.length = previousAudits;
      throw error;
    } finally { transactionActive = false; }
  };
  const mocks = {
    "next/cache": { revalidatePath: () => {} },
    "@/lib/media-object-lock": { lockMediaObject: async () => {} },
    "next/headers": { headers: async () => sessionHeader },
    "@/lib/auth": {
      auth: { api: { getSession: async ({ headers, query }) => {
        assert.equal(headers, sessionHeader);
        assert.equal(query.disableCookieCache, true);
        if (failSession) throw new Error("Internal fixture detail");
        return role ? {
          user: { id: "actor-1", role, banned },
          session: { impersonatedBy: impersonated ? "other-admin" : null },
        } : null;
      } } },
    },
    "@/lib/prisma": { prisma },
    "@/lib/audit": { createAuditLog: async (entry) => audits.push(entry) },
  };
  const cache = new Map();

  function load(path) {
    if (cache.has(path)) return cache.get(path).exports;
    const source = readFileSync(new URL("../" + path, import.meta.url), "utf8");
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true },
    });
    const moduleRecord = { exports: {} };
    cache.set(path, moduleRecord);
    const loadImport = (name) => {
      if (Object.hasOwn(mocks, name)) return mocks[name];
      if (name.startsWith("@/")) return load("src/" + name.slice(2) + ".ts");
      return require(name);
    };
    // Never inherit live storage configuration or network access in these tests.
    const env = storageFetch ? {
      CLOUDINARY_CLOUD_NAME: "fixture", CLOUDINARY_API_KEY: "fixture", CLOUDINARY_API_SECRET: "fixture",
    } : {};
    new Function("require", "module", "exports", "process", "fetch", outputText)(
      loadImport, moduleRecord, moduleRecord.exports, { env }, storageFetch,
    );
    return moduleRecord.exports;
  }

  return { load, writes, audits, calls, prisma, getUser: () => userRecord, getUserQuery: () => userQuery };
}

const anime = { title: "Fixture movie", type: "movie", status: "finished" };
const season = { animeId: "record-1", number: "1" };
const episode = { animeId: "record-1", episodeNumber: "1", title: "Fixture episode" };
const subtitle = { animeId: "record-1", fileUrl: "https://res.cloudinary.com/example/raw/upload/fixture.srt" };
const methods = [
  ["anime", "GET"], ["anime", "POST", anime],
  ["anime/[id]", "GET"], ["anime/[id]", "PATCH", { title: "Updated" }], ["anime/[id]", "DELETE"],
  ["season", "GET"], ["season", "POST", season],
  ["season/[id]", "GET"], ["season/[id]", "PATCH", { number: 2 }], ["season/[id]", "DELETE"],
  ["episode", "POST", episode], ["episode/bulk", "POST", [episode]],
  ["episode/[id]", "GET"], ["episode/[id]", "PATCH", { title: "Updated" }], ["episode/[id]", "DELETE"],
  ["episode", "GET"], ["subtitle", "GET"], ["subtitle", "POST", subtitle],
  ["subtitle/[id]", "GET"], ["subtitle/[id]", "PATCH", { versionLabel: "v2" }],
  ["subtitle/[id]", "DELETE"],
  ["users", "GET"], ["users", "PATCH", { userId: "record-1", role: "Developer" }],
];

async function invoke(fixture, route, method, body, id = "record-1", query = "") {
  const handler = fixture.load("src/app/api/admin/" + route + "/route.ts")[method];
  const request = new Request("http://localhost/api/admin/" + route + query, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return handler(request, { params: Promise.resolve({ id }) });
}

for (const role of [null, "User", "SEO", "Developer", "SuperAdmin"]) {
  test("Admin route status and database access for " + (role ?? "anonymous"), async () => {
    const fixture = loadAdminRoutes(role);
    for (const [route, method, body] of methods) {
      const calls = fixture.calls.length;
      const allowed = role === "SuperAdmin" || (role === "Developer" && route !== "users");
      const expected = role === null ? 401 : !allowed ? 403 : method === "POST" ? 201 : 200;
      const response = await invoke(fixture, route, method, body);
      assert.equal(response.status, expected, method + " " + route);
      if (!allowed) assert.equal(fixture.calls.length, calls, "A denied request must not reach Prisma");
      if (allowed && method === "GET") assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    }
  });
}

test("Banned, impersonated and unrecognized roles fail closed", async () => {
  for (const fixture of [
    loadAdminRoutes("SuperAdmin", { banned: true }),
    loadAdminRoutes("SuperAdmin", { impersonated: true }),
    loadAdminRoutes("Admin"),
  ]) {
    assert.equal((await invoke(fixture, "users", "GET")).status, 403);
    assert.equal(fixture.calls.length, 0);
  }
});

test("Session service failures return a generic error", async (context) => {
  context.mock.method(console, "error", () => {});
  const fixture = loadAdminRoutes("Developer", { failSession: true });
  const response = await invoke(fixture, "anime", "GET");
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Session verification unavailable" });
  assert.equal(fixture.calls.length, 0);
});

test("Invalid parameters and payloads fail before database access", async () => {
  const fixture = loadAdminRoutes("SuperAdmin");
  assert.equal((await invoke(fixture, "anime/[id]", "DELETE", undefined, "invalid/id")).status, 400);
  assert.equal((await invoke(fixture, "season", "GET", undefined, undefined, "?select=wrong")).status, 400);
  assert.equal((await invoke(fixture, "episode", "POST", { ...episode, episodeNumber: "1.5" })).status, 400);
  assert.equal((await invoke(fixture, "episode/bulk", "POST", [])).status, 400);
  assert.equal((await invoke(fixture, "subtitle", "POST", { ...subtitle, isVerified: "false" })).status, 400);
  assert.equal((await invoke(fixture, "subtitle", "POST", { ...subtitle, fileUrl: "invalid" })).status, 400);
  assert.equal((await invoke(fixture, "subtitle", "POST", { ...subtitle, fileUrl: "https://media.example.test/fixture.srt" })).status, 400);
  assert.equal((await invoke(fixture, "users", "PATCH", { userId: "record-1", role: "Admin" })).status, 400);
  assert.equal((await invoke(fixture, "users", "PATCH", { userId: "record-1", role: "Developer", email: "ignored@example.test" })).status, 400);
  assert.equal(fixture.calls.length, 0);
});

test("SuperAdmin user search and role filtering use the existing list contract", async () => {
  const fixture = loadAdminRoutes("SuperAdmin");
  const response = await invoke(fixture, "users", "GET", undefined, undefined, "?search=Alice&role=Developer");
  assert.equal(response.status, 200);
  assert.deepEqual(fixture.getUserQuery().where, {
    role: "Developer",
    OR: [
      { name: { contains: "Alice", mode: "insensitive" } },
      { username: { contains: "Alice", mode: "insensitive" } },
      { email: { contains: "Alice", mode: "insensitive" } },
    ],
  });
});

test("User role changes are audited, and self-demotion and self-suspension are denied", async () => {
  const fixture = loadAdminRoutes("SuperAdmin");
  assert.equal((await invoke(fixture, "users", "PATCH", { userId: "actor-1", role: "Developer" })).status, 403);
  assert.equal((await invoke(fixture, "users", "PATCH", { userId: "actor-1", banned: true })).status, 403);
  assert.equal(fixture.writes.length, 0);
  const response = await invoke(fixture, "users", "PATCH", { userId: "record-1", role: "Developer" });
  assert.equal(response.status, 200);
  assert.deepEqual(fixture.audits, [{
    userId: "actor-1",
    action: "ADMIN_ROLE_CHANGE",
    details: { targetUserId: "record-1", oldRole: "User", newRole: "Developer" },
  }]);
});

test("Suspension, unsuspension, combined updates and no-ops write the required audit rows", async () => {
  const fixture = loadAdminRoutes("SuperAdmin");
  const patch = (body) => invoke(fixture, "users", "PATCH", { userId: "record-1", ...body });
  assert.equal((await patch({ role: "Developer", banned: true, banReason: "Policy violation" })).status, 200);
  assert.deepEqual(fixture.audits.map((entry) => entry.action), ["ADMIN_ROLE_CHANGE", "ADMIN_USER_BAN"]);
  assert.deepEqual(fixture.audits[1].details, {
    targetUserId: "record-1", oldBanned: false, newBanned: true, reason: "Policy violation",
  });
  assert.equal((await patch({ role: "Developer", banned: true, banReason: "Policy violation" })).status, 200);
  assert.equal(fixture.audits.length, 2);
  assert.equal((await patch({ banned: false })).status, 200);
  assert.equal(fixture.audits[2].action, "ADMIN_USER_UNBAN");
  assert.deepEqual(fixture.audits[2].details, {
    targetUserId: "record-1", oldBanned: true, newBanned: false, reason: "Policy violation",
  });
});

test("Audit insertion failure rolls back user mutation and all audit rows", async () => {
  const fixture = loadAdminRoutes("SuperAdmin", { failAuditAt: 2 });
  const response = await invoke(fixture, "users", "PATCH", {
    userId: "record-1", role: "Developer", banned: true, banReason: "Policy violation",
  });
  assert.equal(response.status, 500);
  assert.deepEqual(fixture.getUser(), { id: "record-1", animeId: "record-1", role: "User", banned: false });
  assert.deepEqual(fixture.audits, []);
});

test("Titles accept alternate titles, preserve slugs and require classification for publication", async () => {
  const fixture = loadAdminRoutes("Developer");
  const { writes, prisma } = fixture;
  assert.equal((await invoke(fixture, "anime", "POST", { ...anime, slug: "Bad url" })).status, 400);
  assert.equal((await invoke(fixture, "anime", "POST", { ...anime, isPublished: true })).status, 400);
  assert.equal((await invoke(fixture, "anime", "POST", {
    ...anime, titleEnglish: "Alt", titleJapanese: "Original", releaseYear: 2022,
    category: "Movies", isPublished: true,
  })).status, 201);
  assert.match(writes[0].slug, /^fixture-movie-[a-f0-9]+$/);
  assert.equal(writes[0].titleJapanese, "Original");
  assert.equal(writes[0].releaseDate.toISOString(), "2022-01-01T00:00:00.000Z");
  assert.equal((await invoke(fixture, "anime", "POST", { ...anime, category: "Documentary", cardDescription: "A compact card summary." })).status, 201);
  assert.equal(writes[1].category, "Documentary");
  assert.equal(writes[1].cardDescription, "A compact card summary.");
  prisma.anime.findUnique = async () => ({ ...writes[0], mediaAssets: [] });
  assert.equal((await invoke(fixture, "anime/[id]", "PATCH", { title: "Renamed", isPublished: false })).status, 200);
  assert.equal(writes[2].slug, writes[0].slug);
  assert.equal(writes[2].isPublished, false);
  prisma.anime.create = async () => { throw Object.assign(new Error(), { code: "P2002" }); };
  assert.equal((await invoke(fixture, "anime", "POST", { ...anime, slug: "taken" })).status, 409);
});

test("Reject cross-title associations, unpublished parents and unsafe deletes", async () => {
  const fixture = loadAdminRoutes("SuperAdmin");
  const { prisma } = fixture;
  assert.equal((await invoke(fixture, "subtitle", "POST", { ...subtitle, animeId: "other", episodeId: "e" })).status, 400);
  assert.equal((await invoke(fixture, "subtitle", "POST", { ...subtitle, isPublished: true })).status, 409);
  assert.equal((await invoke(fixture, "subtitle/[id]", "PATCH", { animeId: null, episodeId: null })).status, 400);
  assert.equal((await invoke(fixture, "subtitle/[id]", "PATCH", { downloads: 7 })).status, 400);
  assert.equal((await invoke(fixture, "episode", "GET", undefined, "", "?seasonId=bad%2Fid")).status, 400);
  assert.equal(fixture.writes.length, 0);
  for (const model of ["anime", "season", "episode", "subtitle"]) {
    if (model === "subtitle") prisma.subtitle.findUnique = async () => ({ id: "record-1", isPublished: true, mediaAssets: [], animeId: "record-1", episode: null });
    else prisma[model].deleteMany = async () => ({ count: 0 });
    const response = await invoke(fixture, model + "/[id]", "DELETE");
    assert.equal(response.status, 409);
    if (model === "anime") assert.match((await response.json()).error, /unpublish the title before deleting/i);
    if (model === "subtitle") assert.match((await response.json()).error, /unpublish.*first/i);
  }
});

test("Deleting an unpublished subtitle detaches its Neon asset and queues existing cleanup", async () => {
  const fixture = loadAdminRoutes("Developer");
  const { prisma } = fixture;
  const asset = { id: "asset-1", provider: "NEON", bucket: "subtitles", objectKey: "opaque-object-key", retiredAt: null, subtitleId: "record-1" };
  let deleted = false;
  prisma.subtitle.findUnique = async () => ({ id: "record-1", isPublished: false, animeId: "title-1", episode: null, mediaAssets: [asset] });
  prisma.mediaAsset.findUnique = async () => asset;
  prisma.mediaAsset.updateMany = async ({ where, data }) => {
    assert.equal(where.id, asset.id);
    assert.equal(where.subtitleId, "record-1");
    assert.equal(data.subtitleId, null);
    assert.ok(data.retiredAt instanceof Date);
    return { count: 1 };
  };
  prisma.mediaObjectCleanup.upsert = async ({ where, create }) => {
    assert.equal(where.mediaAssetId, asset.id);
    assert.equal(create.mediaAssetId, asset.id);
    return { id: "cleanup-1" };
  };
  prisma.subtitle.delete = async ({ where }) => { assert.equal(where.id, "record-1"); deleted = true; return {}; };

  const response = await invoke(fixture, "subtitle/[id]", "DELETE");
  assert.equal(response.status, 200);
  assert.equal((await response.json()).success, true);
  assert.equal(deleted, true);
});

test("Subtitle writes retain version, uploader and independent publication/verification flags", async () => {
  const fixture = loadAdminRoutes("Developer");
  fixture.prisma.anime.findUnique = async () => ({ id: "record-1", isPublished: true });
  assert.equal((await invoke(fixture, "subtitle", "POST", {
    ...subtitle, format: "VTT", versionLabel: "WEB", isVerified: true, fileSizeKb: 2,
  })).status, 201);
  assert.equal(fixture.writes[0].uploadedById, "actor-1");
  assert.equal(fixture.writes[0].versionLabel, "WEB");
  assert.equal(fixture.writes[0].isVerified, true);
  assert.ok(!fixture.writes[0].isPublished);
  for (const isPublished of [true, false]) {
    assert.equal((await invoke(fixture, "subtitle/[id]", "PATCH", { isPublished })).status, 200);
    assert.equal(fixture.writes.at(-1).isPublished, isPublished);
  }
});

function uploadRequest(name, text, type = "text/plain") {
  const body = new FormData();
  body.set("file", new File([text], name, { type }));
  body.set("animeId", "record-1");
  return new Request("http://localhost/api/admin/subtitle", { method: "POST", body });
}

test("Multipart requests reject unauthorized access, binary files and malformed cues", async () => {
  const fixture = loadAdminRoutes("Developer");
  const route = "src/app/api/admin/subtitle/route.ts";
  const denied = loadAdminRoutes("SEO");
  assert.equal((await denied.load(route).POST(uploadRequest("file.srt", "text"))).status, 403);
  for (const request of [
    uploadRequest("file.exe", "anything"),
    uploadRequest("file.srt", "fake"),
    uploadRequest("file.ass", new Uint8Array([0, 255])),
    uploadRequest("file.vtt", "WEBVTT\n", "image/jpeg"),
  ]) {
    assert.equal((await fixture.load(route).POST(request)).status, 400);
  }
  assert.equal((await fixture.load(route).POST(uploadRequest("file.srt", "a".repeat(4194305)))).status, 413);
  assert.equal(fixture.calls.length, 0);
});

test("Accept real subtitle cue shapes and derive file size and format server-side", async () => {
  const { readSubtitleUpload } = loadAdminRoutes("Developer").load("src/lib/subtitle-storage.ts");
  for (const [format, text] of [
    ["SRT", "1\r\n00:00:01,000 --> 00:00:02,000\r\nHello"],
    ["VTT", "WEBVTT\n\n00:01.000 --> 00:02.000\nHello"],
    ["ASS", "[Script Info]\n[Events]\nDialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,Hello"],
  ]) {
    const result = await readSubtitleUpload(uploadRequest("a." + format, text));
    assert.equal(result.data.format, format);
    assert.equal(result.data.fileSizeKb, 1);
  }
});

test("Multipart replacement requires storage success and resets the previous file's approvals", async () => {
  const path = "src/app/api/admin/subtitle/[id]/route.ts";
  const replace = (fixture) => fixture.load(path).PATCH(
    uploadRequest("review.srt", "1\n00:00:01,000 --> 00:00:02,000\nText"),
    { params: Promise.resolve({ id: "record-1" }) },
  );
  const missing = loadAdminRoutes("Developer");
  assert.equal((await replace(missing)).status, 503);
  assert.equal(missing.writes.length, 0);
  const failed = loadAdminRoutes("Developer", { storageFetch: async () => new Response(null, { status: 502 }) });
  assert.equal((await replace(failed)).status, 502);
  assert.equal(failed.writes.length, 0);

  const fixture = loadAdminRoutes("SuperAdmin", {
    storageFetch: async (url, { body }) => {
      assert.equal(url, "https://api.cloudinary.com/v1_1/fixture/raw/upload");
      assert.equal(body.get("type"), "authenticated");
      assert.equal(body.get("overwrite"), "false");
      assert.match(body.get("signature"), /^[a-f0-9]{64}$/);
      assert.match(body.get("public_id"), /^admin_upload\/subtitles\/[a-f0-9-]+\.srt$/);
      return Response.json({
        bytes: body.get("file").size, resource_type: "raw", type: "authenticated", public_id: body.get("public_id"),
      });
    },
  });
  assert.equal((await replace(fixture)).status, 200);
  const [written] = fixture.writes;
  assert.equal(written.isPublished, false);
  assert.equal(written.isVerified, false);
  assert.equal(written.fileSizeKb, 1);
  assert.equal(written.uploadedById, "actor-1");
  const { subtitleDeliveryUrl } = fixture.load("src/lib/subtitle-storage.ts");
  assert.match(subtitleDeliveryUrl(written.fileUrl), /\/authenticated\/s--[\w-]{8}--\//);
  assert.throws(() => subtitleDeliveryUrl(written.fileUrl.replace("admin_upload", "other")));
});

test("failed Cloudinary subtitle replacement attempts to remove the newly uploaded file", async () => {
  let deleteAttempted = false;
  const fixture = loadAdminRoutes("Developer", {
    failSubtitleUpdate: true,
    storageFetch: async (url, options) => {
      if (url.endsWith("/raw/destroy")) {
        deleteAttempted = true;
        assert.equal(options.body.get("type"), "authenticated");
        assert.match(options.body.get("public_id"), /^admin_upload\/subtitles\/[a-f0-9-]+\.srt$/);
        return Response.json({ result: "ok" });
      }
      const body = options.body;
      return Response.json({ bytes: body.get("file").size, resource_type: "raw", type: "authenticated", public_id: body.get("public_id") });
    },
  });
  const response = await fixture.load("src/app/api/admin/subtitle/[id]/route.ts").PATCH(
    uploadRequest("replacement.srt", "1\n00:00:01,000 --> 00:00:02,000\nText"),
    { params: Promise.resolve({ id: "record-1" }) },
  );
  assert.equal(response.status, 500);
  assert.equal(deleteAttempted, true);
  assert.equal(fixture.writes.length, 0);
});

test("Movie titles reject episode create and bulk create", async () => {
  const fixture = loadAdminRoutes("Developer", { titleType: "Movie" });
  const single = await invoke(fixture, "episode", "POST", episode);
  assert.equal(single.status, 400);
  assert.match((await single.json()).error, /Movie titles cannot have episodes/);
  const bulk = await invoke(fixture, "episode/bulk", "POST", [episode]);
  assert.equal(bulk.status, 207);
  assert.match((await bulk.json()).results[0].error, /Movie titles cannot have episodes/);
  assert.equal(fixture.writes.some((write) => write?.animeId === "record-1" && write?.episodeNumber), false);
  assert.equal((await invoke(fixture, "episode/[id]", "PATCH", { title: "Changed" })).status, 400);
  assert.equal((await invoke(fixture, "season", "POST", season)).status, 400);
});

test("subtitle creation rejects duplicate metadata and mismatched episode ownership", async () => {
  const payload = { animeId: "record-1", episodeId: "record-1", language: "en", languageName: "English", format: "SRT", fileSizeKb: 3, versionLabel: "v1" };
  const duplicate = loadAdminRoutes("Developer", { duplicateSubtitle: true });
  const duplicateResponse = await invoke(duplicate, "subtitle", "POST", payload);
  assert.equal(duplicateResponse.status, 409);
  assert.match((await duplicateResponse.json()).error, /same title, episode, language/);
  assert.equal(duplicate.writes.length, 0);

  const mismatch = loadAdminRoutes("Developer", { episodeAnimeId: "another-title" });
  assert.equal((await invoke(mismatch, "subtitle", "POST", payload)).status, 400);
  assert.equal(mismatch.writes.length, 0);
});

test("admin title and subtitle lists cap page size and expose stable pagination metadata", async () => {
  const fixture = loadAdminRoutes("Developer");
  const animeResponse = await invoke(fixture, "anime", "GET", undefined, "record-1", "?page=1&pageSize=10000");
  assert.equal(animeResponse.status, 200);
  assert.equal(animeResponse.headers.get("x-page-size"), "100");
  const subtitleResponse = await invoke(fixture, "subtitle", "GET", undefined, "record-1", "?page=2&pageSize=500");
  assert.equal(subtitleResponse.status, 200);
  assert.equal(subtitleResponse.headers.get("x-page"), "2");
  assert.equal(subtitleResponse.headers.get("x-page-size"), "100");
  assert.equal((await invoke(fixture, "anime", "GET", undefined, "record-1", "?page=0")).status, 400);
});
