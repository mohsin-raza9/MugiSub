import assert from "node:assert/strict";
import test from "node:test";
import {
  AbortMultipartUploadCommand, CompleteMultipartUploadCommand, CreateMultipartUploadCommand,
  DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, UploadPartCommand,
} from "@aws-sdk/client-s3";
import { createNeonObjectStorage, NeonStorageError } from "../src/lib/neon-object-storage.ts";

const env = {
  NEON_S3_ENDPOINT: "https://storage.example.test",
  NEON_S3_BUCKET: "mugisub-media",
  NEON_S3_REGION: "ap-southeast-1",
  NEON_S3_ACCESS_KEY_ID: "fixture-access",
  NEON_S3_SECRET_ACCESS_KEY: "fixture-secret",
};
const bytes = {
  subtitles: new TextEncoder().encode("WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHi"),
  posters: Uint8Array.from([255, 216, 0, 255, 217]),
  banners: Uint8Array.from([137,80,78,71,13,10,26,10]),
  thumbnails: new TextEncoder().encode("RIFF0000WEBP"),
  trailers: new TextEncoder().encode("\0\0\0\x18ftypisom"),
};
function fixture({ failOn } = {}) {
  const commands = [];
  const client = { async send(command) {
    commands.push(command);
    if (failOn?.(command)) throw new Error("secret provider detail");
    if (command instanceof CreateMultipartUploadCommand) return { UploadId: "upload-1" };
    if (command instanceof UploadPartCommand) return { ETag: "etag-" + command.input.PartNumber };
    if (command instanceof HeadObjectCommand) return { ContentLength: 5, ContentType: "image/jpeg", ETag: "etag" };
    if (command instanceof GetObjectCommand) return { Body: { fixture: true }, ContentType: "text/vtt" };
    return {};
  }};
  const sign = async (_client, command, options) => {
    commands.push(command);
    assert.equal(options.expiresIn, 300);
    return "https://signed.example.test/object";
  };
  return { storage: createNeonObjectStorage({ env, client, sign }), commands };
}
test("uploads all asset types with validated content and generated keys", async () => {
  const { storage, commands } = fixture();
  for (const [type, extension, mime] of [
    ["subtitles", "vtt", "text/vtt"], ["posters", "jpg", "image/jpeg"],
    ["banners", "png", "image/png"], ["thumbnails", "webp", "image/webp"],
    ["trailers", "mp4", "video/mp4"],
  ]) {
    const key = storage.reserveKey(type, "x." + extension);
    assert.equal(await storage.uploadAtKey(key, bytes[type]), key);
    const sent = commands.at(-1);
    assert.ok(sent instanceof PutObjectCommand);
    assert.equal(sent.input.ContentType, mime);
    assert.equal(sent.input.Key, key);
  }
  assert.equal(new Set(commands.map(x => x.input.Key)).size, 5);
});
test("rejects spoofed, oversized, unsafe and malformed input before storage", async () => {
  const { storage, commands } = fixture();
  await assert.rejects(storage.upload("posters", "a.jpg", new Uint8Array([1, 2])), { code: "INVALID_INPUT" });
  await assert.rejects(storage.upload("trailers", "a.exe", bytes.trailers), { code: "INVALID_INPUT" });
  await assert.rejects(storage.remove("../outside"), { code: "INVALID_INPUT" });
  assert.equal(commands.length, 0);
  assert.throws(() => createNeonObjectStorage({ env: { ...env, NEON_S3_MAX_POSTER_BYTES: "0" } }), { code: "CONFIGURATION" });
  const small = fixture({}).storage;
  const configured = createNeonObjectStorage({ env: { ...env, NEON_S3_MAX_POSTER_BYTES: "4" }, client: { send: async () => { throw new Error("request should not happen"); } } });
  await assert.rejects(configured.upload("posters", "a.jpg", bytes.posters), { code: "INVALID_INPUT" });
  assert.ok(small.reserveKey("posters", "a.jpg"));
});
test("streams trailers in parts and aborts an incomplete upload", async () => {
  const trailer = new Uint8Array(5 * 1024 * 1024 + 8);
  trailer.set(bytes.trailers);
  const stream = async function* () {
    yield trailer.subarray(0, 100);
    yield trailer.subarray(100);
  };
  const { storage, commands } = fixture();
  await storage.upload("trailers", "a.mp4", stream());
  assert.equal(commands.filter(x => x instanceof UploadPartCommand).length, 2);
  assert.ok(commands.some(x => x instanceof CompleteMultipartUploadCommand));
  const failed = fixture({ failOn: x => x instanceof UploadPartCommand });
  await assert.rejects(failed.storage.upload("trailers", "a.mp4", stream()), error => {
    assert.ok(error instanceof NeonStorageError);
    assert.equal(error.code, "UPLOAD_FAILED");
    assert.doesNotMatch(error.message, /secret provider detail/);
    return true;
  });
  assert.ok(failed.commands.some(x => x instanceof AbortMultipartUploadCommand));
});
test("heads, verifies, reads, deletes and signs validated keys", async () => {
  const { storage, commands } = fixture();
  const key = storage.reserveKey("posters", "a.jpg");
  assert.deepEqual(await storage.head(key), { contentType: "image/jpeg", sizeBytes: 5, eTag: "etag" });
  assert.equal(await storage.verify(key, { sizeBytes: 5, contentType: "image/jpeg" }), true);
  assert.equal(await storage.verify(key, { sizeBytes: 6 }), false);
  assert.deepEqual((await storage.get(key)).body, { fixture: true });
  assert.equal(await storage.signedReadUrl(key), "https://signed.example.test/object");
  await storage.remove(key);
  assert.ok(commands.at(-1) instanceof DeleteObjectCommand);
  await assert.rejects(storage.signedReadUrl(key, 3601), { code: "INVALID_INPUT" });
});
test("large non-trailer objects stay bounded by their configured limit", async () => {
  const { storage, commands } = fixture();
  const image = new Uint8Array(6 * 1024 * 1024);
  image.set(bytes.banners);
  await storage.upload("banners", "large.png", image);
  assert.ok(commands.at(-1) instanceof PutObjectCommand);
  assert.equal(commands.at(-1).input.Body.byteLength, image.byteLength);
});
test("interrupted multipart streams are aborted for intent recovery", async () => {
  const first = new Uint8Array(5 * 1024 * 1024);
  first.set(bytes.trailers);
  const stream = async function* () { yield first; throw new Error("secret stream detail"); };
  const { storage, commands } = fixture();
  await assert.rejects(storage.upload("trailers", "a.mp4", stream()), { code: "UPLOAD_FAILED" });
  assert.ok(commands.at(-1) instanceof AbortMultipartUploadCommand);
});


test('direct upload signs a one-hour content-type-bound PUT without sending file bytes', async () => {
  const commands = [];
  const storage = createNeonObjectStorage({ env, client: { send: async () => assert.fail('Presigning must not contact storage') },
    sign: async (_client, command, options) => {
      commands.push(command);
      assert.ok(command instanceof PutObjectCommand);
      assert.equal(options.expiresIn, 3600);
      assert.ok(options.signableHeaders.has('content-type'));
      assert.equal(command.input.Body, undefined);
      return 'https://storage.example.test/signed-put';
    } });
  const key = storage.reserveKey('trailers', 'large.mp4');
  const result = await storage.signedUploadUrl(key);
  assert.equal(result.headers['Content-Type'], 'video/mp4');
  assert.equal(storage.maxUploadBytes('trailers'), 1024 ** 3);
  assert.equal(commands.length, 1);
});

test('direct upload inspects only a bounded trailer prefix even for a 1 GiB object', async () => {
  const commands = [];
  const storage = createNeonObjectStorage({ env, client: { send: async command => {
    commands.push(command);
    if (command instanceof HeadObjectCommand) return { ContentLength: 1024 ** 3, ContentType: 'video/mp4' };
    if (command instanceof GetObjectCommand) return { Body: (async function* () { yield bytes.trailers; })() };
    assert.fail('Unexpected command');
  } } });
  const result = await storage.inspectUploaded(storage.reserveKey('trailers', 'large.mp4'));
  assert.equal(result.sizeBytes, 1024 ** 3);
  assert.equal(commands.at(-1).input.Range, 'bytes=0-11');
});

test('direct upload inspection rejects spoofed bytes, oversized objects, and an ignored range', async () => {
  for (const [size, content] of [[12, new Uint8Array(12)], [1024 ** 3 + 1, bytes.trailers], [12, new Uint8Array(100)]]) {
    const storage = createNeonObjectStorage({ env, client: { send: async command => {
      if (command instanceof HeadObjectCommand) return { ContentLength: size, ContentType: 'video/mp4' };
      return { Body: (async function* () { yield content; })() };
    } } });
    await assert.rejects(storage.inspectUploaded(storage.reserveKey('trailers', 'large.mp4')), { code: 'INVALID_INPUT' });
  }
});

test('direct upload copies browser staging bytes to a separate immutable destination', async () => {
  const { CopyObjectCommand } = await import('@aws-sdk/client-s3');
  const commands = [];
  const storage = createNeonObjectStorage({ env, client: { send: async command => { commands.push(command); return {}; } } });
  const source = storage.reserveKey('posters', 'source.jpg');
  const destination = storage.reserveKey('posters', 'destination.jpg');
  await storage.copyUploaded(source, destination);
  assert.ok(commands[0] instanceof CopyObjectCommand);
  assert.equal(commands[0].input.CopySource, encodeURIComponent(env.NEON_S3_BUCKET + '/' + source));
  assert.equal(commands[0].input.Key, destination);
  await assert.rejects(storage.copyUploaded(source, source), { code: 'INVALID_INPUT' });
});

test('direct upload presigning avoids the SDK empty-body checksum without network access', async () => {
  const storage = createNeonObjectStorage({ env });
  const upload = await storage.signedUploadUrl(storage.reserveKey('trailers', 'large.mp4'));
  const url = new URL(upload.url);
  assert.equal(url.searchParams.get('X-Amz-Expires'), '3600');
  assert.ok(url.searchParams.get('X-Amz-SignedHeaders').includes('content-type'));
  assert.equal([...url.searchParams.keys()].some(key => key.toLowerCase().startsWith('x-amz-checksum-')), false);
});
