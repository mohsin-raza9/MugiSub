import { randomUUID } from "node:crypto";
import {
  AbortMultipartUploadCommand, CompleteMultipartUploadCommand, CreateMultipartUploadCommand,
  CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client, UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

// Persist a reserved key in MediaUploadIntent before calling uploadAtKey.
const formats = {
  subtitles: { srt: "application/x-subrip", ass: "text/x-ssa", vtt: "text/vtt" },
  posters: { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", avif: "image/avif" },
  banners: { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", avif: "image/avif" },
  thumbnails: { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", avif: "image/avif" },
  trailers: { mp4: "video/mp4", webm: "video/webm" },
} as const;
export type NeonAssetType = keyof typeof formats;
type Input = Uint8Array | AsyncIterable<Uint8Array>;
const partSize = 5 * 1024 * 1024;
const defaultLimits: Record<NeonAssetType, number> = {
  subtitles: 4 * 1024 * 1024, posters: 10 * 1024 * 1024, banners: 15 * 1024 * 1024,
  thumbnails: 5 * 1024 * 1024, trailers: 1024 * 1024 * 1024,
};
const limitVars: Record<NeonAssetType, string> = {
  subtitles: "NEON_S3_MAX_SUBTITLE_BYTES", posters: "NEON_S3_MAX_POSTER_BYTES",
  banners: "NEON_S3_MAX_BANNER_BYTES", thumbnails: "NEON_S3_MAX_THUMBNAIL_BYTES",
  trailers: "NEON_S3_MAX_TRAILER_BYTES",
};

export class NeonStorageError extends Error {
  constructor(readonly code: "CONFIGURATION" | "INVALID_INPUT" | "UPLOAD_FAILED" | "DELETE_FAILED" | "READ_FAILED") {
    super("Object storage " + code.toLowerCase().replaceAll("_", " "));
    this.name = "NeonStorageError";
  }
}

function configFrom(env: NodeJS.ProcessEnv) {
  let endpoint: URL;
  try { endpoint = new URL(env.NEON_S3_ENDPOINT || ""); } catch { throw new NeonStorageError("CONFIGURATION"); }
  const bucket = env.NEON_S3_BUCKET;
  const region = env.NEON_S3_REGION;
  const accessKeyId = env.NEON_S3_ACCESS_KEY_ID;
  const secretAccessKey = env.NEON_S3_SECRET_ACCESS_KEY;
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
    endpoint.pathname !== "/" || !bucket || !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket) ||
    !region || !/^[a-z0-9-]+$/.test(region) || !accessKeyId || !secretAccessKey) throw new NeonStorageError("CONFIGURATION");
  const limits = {} as Record<NeonAssetType, number>;
  for (const type of Object.keys(formats) as NeonAssetType[]) {
    const raw = env[limitVars[type]];
    if (raw !== undefined && !/^[1-9][0-9]*$/.test(raw)) throw new NeonStorageError("CONFIGURATION");
    const value = raw === undefined ? defaultLimits[type] : Number(raw);
    if (!Number.isSafeInteger(value) || value < 1) throw new NeonStorageError("CONFIGURATION");
    limits[type] = value;
  }
  return { endpoint: endpoint.origin, bucket, region, accessKeyId, secretAccessKey, limits };
}

function keyInfo(key: string) {
  const match = /^(subtitles|posters|banners|thumbnails|trailers)\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.([a-z0-9]+)$/.exec(key);
  if (!match) return null;
  const type = match[1] as NeonAssetType;
  const mime = (formats[type] as Record<string, string>)[match[2]];
  return mime ? { type, extension: match[2], mime } : null;
}

function validContent(ext: string, bytes: Uint8Array) {
  if (["srt", "ass", "vtt"].includes(ext)) {
    let value: string;
    try { value = new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, ""); } catch { return false; }
    if (value.includes("\0")) return false;
    if (ext === "vtt") return /^WEBVTT(?:\s|$)/.test(value);
    if (ext === "ass") return /\[(Script Info|Events)\]/i.test(value);
    return /\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->\s*\d{2}:\d{2}:\d{2}[,.]\d{3}/.test(value);
  }
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  if (ext === "jpg" || ext === "jpeg") return bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 && bytes.at(-2) === 255 && bytes.at(-1) === 217;
  if (ext === "png") return bytes.length >= 8 && [137,80,78,71,13,10,26,10].every((x, i) => bytes[i] === x);
  if (ext === "webp") return bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
  if (ext === "avif") return bytes.length >= 12 && ascii(4, 8) === "ftyp" && ["avif", "avis"].includes(ascii(8, 12));
  if (ext === "mp4") return bytes.length >= 12 && ascii(4, 8) === "ftyp";
  if (ext === "webm") return bytes.length >= 4 && [26,69,223,163].every((x, i) => bytes[i] === x);
  return false;
}

async function* inputChunks(input: Input) {
  if (input instanceof Uint8Array) { yield input; return; }
  if (!input || typeof input[Symbol.asyncIterator] !== "function") throw new NeonStorageError("INVALID_INPUT");
  for await (const chunk of input) {
    if (!(chunk instanceof Uint8Array)) throw new NeonStorageError("INVALID_INPUT");
    yield chunk;
  }
}

export function createNeonObjectStorage({ env = process.env, client, sign = getSignedUrl }: {
  env?: NodeJS.ProcessEnv; client?: S3Client; sign?: typeof getSignedUrl;
} = {}) {
  const config = configFrom(env);
  const s3 = client ?? new S3Client({ endpoint: config.endpoint, region: config.region,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey }, forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED' });
  function reserveKey(type: NeonAssetType, filename: string) {
    const ext = typeof filename === "string" ? filename.split(".").pop()?.toLowerCase() ?? "" : "";
    if (!Object.hasOwn(formats, type) || !Object.hasOwn(formats[type], ext)) throw new NeonStorageError("INVALID_INPUT");
    return type + "/" + randomUUID() + "." + ext;
  }
  async function uploadAtKey(key: string, body: Input) {
    const info = keyInfo(key);
    if (!info) throw new NeonStorageError("INVALID_INPUT");
    let pending = Buffer.alloc(0);
    let pendingLength = 0;
    let total = 0;
    let uploadId: string | undefined;
    let partNumber = 0;
    const parts: { ETag: string; PartNumber: number }[] = [];
    try {
      for await (const chunk of inputChunks(body)) {
        total += chunk.byteLength;
        if (total > config.limits[info.type]) throw new NeonStorageError("INVALID_INPUT");
        if (info.type !== "trailers") { pending = Buffer.concat([pending, chunk]); continue; }
        let offset = 0;
        while (offset < chunk.byteLength) {
          if (!pending.length) pending = Buffer.allocUnsafe(partSize);
          const take = Math.min(partSize - pendingLength, chunk.length - offset);
          pending.set(chunk.subarray(offset, offset + take), pendingLength);
          pendingLength += take;
          offset += take;
          if (pendingLength === partSize) {
            if (!uploadId) {
              if (!validContent(info.extension, pending)) throw new NeonStorageError("INVALID_INPUT");
              const created = await s3.send(new CreateMultipartUploadCommand({ Bucket: config.bucket, Key: key, ContentType: info.mime }));
              if (!created.UploadId) throw new Error("Missing upload ID");
              uploadId = created.UploadId;
            }
            const sent = await s3.send(new UploadPartCommand({ Bucket: config.bucket, Key: key, UploadId: uploadId, PartNumber: ++partNumber, Body: pending }));
            if (!sent.ETag) throw new Error("Missing ETag");
            parts.push({ ETag: sent.ETag, PartNumber: partNumber });
            pending = Buffer.alloc(0);
            pendingLength = 0;
          }
        }
      }
      if (!total || (!uploadId && !validContent(info.extension, info.type === "trailers" ? pending.subarray(0, pendingLength) : pending))) throw new NeonStorageError("INVALID_INPUT");
      if (uploadId) {
        if (pendingLength) {
          const sent = await s3.send(new UploadPartCommand({ Bucket: config.bucket, Key: key, UploadId: uploadId, PartNumber: ++partNumber, Body: pending.subarray(0, pendingLength) }));
          if (!sent.ETag) throw new Error("Missing ETag");
          parts.push({ ETag: sent.ETag, PartNumber: partNumber });
        }
        await s3.send(new CompleteMultipartUploadCommand({ Bucket: config.bucket, Key: key, UploadId: uploadId, MultipartUpload: { Parts: parts } }));
      } else {
        await s3.send(new PutObjectCommand({ Bucket: config.bucket, Key: key, Body: info.type === "trailers" ? pending.subarray(0, pendingLength) : pending, ContentType: info.mime }));
      }
      return key;
    } catch (error) {
      if (uploadId) {
        try { await s3.send(new AbortMultipartUploadCommand({ Bucket: config.bucket, Key: key, UploadId: uploadId })); }
        catch { /* persisted intent permits later reconciliation */ }
      }
      if (error instanceof NeonStorageError && error.code === "INVALID_INPUT") throw error;
      throw new NeonStorageError("UPLOAD_FAILED");
    }
  }
  async function head(key: string) {
    if (!keyInfo(key)) throw new NeonStorageError("INVALID_INPUT");
    try {
      const result = await s3.send(new HeadObjectCommand({ Bucket: config.bucket, Key: key }));
      return { contentType: result.ContentType, sizeBytes: result.ContentLength, eTag: result.ETag };
    } catch { throw new NeonStorageError("READ_FAILED"); }
  }
  return {
    bucket: config.bucket, reserveKey, uploadAtKey,
    maxUploadBytes(type: NeonAssetType) { return config.limits[type]; },
    async signedUploadUrl(key: string) {
      const info = keyInfo(key);
      if (!info) throw new NeonStorageError('INVALID_INPUT');
      try {
        const url = await sign(s3, new PutObjectCommand({ Bucket: config.bucket, Key: key, ContentType: info.mime }), {
          expiresIn: 3600, signableHeaders: new Set(['content-type']),
        });
        return { url, headers: { 'Content-Type': info.mime } };
      } catch { throw new NeonStorageError('UPLOAD_FAILED'); }
    },
    async copyUploaded(sourceKey: string, destinationKey: string) {
      const info = keyInfo(destinationKey);
      if (!info || !keyInfo(sourceKey) || sourceKey === destinationKey) throw new NeonStorageError('INVALID_INPUT');
      try {
        await s3.send(new CopyObjectCommand({ Bucket: config.bucket, Key: destinationKey,
          CopySource: encodeURIComponent(config.bucket + '/' + sourceKey), MetadataDirective: 'REPLACE', ContentType: info.mime }));
      } catch { throw new NeonStorageError('UPLOAD_FAILED'); }
    },
    async inspectUploaded(key: string) {
      const info = keyInfo(key);
      if (!info) throw new NeonStorageError('INVALID_INPUT');
      const object = await head(key);
      if (!Number.isSafeInteger(object.sizeBytes) || object.sizeBytes! < 1 ||
          object.sizeBytes! > config.limits[info.type] || object.contentType !== info.mime) {
        throw new NeonStorageError('INVALID_INPUT');
      }
      // Trailers need only a signature prefix; other formats use the same bounded validation as server uploads.
      const length = info.type === 'trailers' ? Math.min(12, object.sizeBytes!) : object.sizeBytes!;
      try {
        const response = await s3.send(new GetObjectCommand({ Bucket: config.bucket, Key: key, Range: `bytes=0-${length - 1}` }));
        if (!response.Body) throw new Error('Missing object');
        const chunks: Uint8Array[] = [];
        let total = 0;
        for await (const chunk of response.Body as AsyncIterable<Uint8Array>) {
          total += chunk.byteLength;
          if (total > length) throw new NeonStorageError('INVALID_INPUT');
          chunks.push(chunk);
        }
        if (total !== length || !validContent(info.extension, Buffer.concat(chunks))) throw new NeonStorageError('INVALID_INPUT');
        return object;
      } catch (error) {
        if (error instanceof NeonStorageError) throw error;
        throw new NeonStorageError('READ_FAILED');
      }
    },
    expectedContentType(type: NeonAssetType, filename: string) {
      const ext = typeof filename === "string" ? filename.split(".").pop()?.toLowerCase() ?? "" : "";
      if (!Object.hasOwn(formats, type) || !Object.hasOwn(formats[type], ext)) return null;
      return (formats[type] as Record<string, string>)[ext];
    },
    async upload(type: NeonAssetType, filename: string, body: Input) {
      return uploadAtKey(reserveKey(type, filename), body);
    },
    head,
    async verify(key: string, expected: { sizeBytes: number; contentType?: string }) {
      if (!keyInfo(key) || !Number.isSafeInteger(expected.sizeBytes) || expected.sizeBytes < 1) throw new NeonStorageError("INVALID_INPUT");
      const actual = await head(key);
      return actual.sizeBytes === expected.sizeBytes && (!expected.contentType || actual.contentType === expected.contentType);
    },
    async remove(key: string) {
      if (!keyInfo(key)) throw new NeonStorageError("INVALID_INPUT");
      try { await s3.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key })); }
      catch { throw new NeonStorageError("DELETE_FAILED"); }
    },
    async get(key: string) {
      if (!keyInfo(key)) throw new NeonStorageError("INVALID_INPUT");
      try {
        const result = await s3.send(new GetObjectCommand({ Bucket: config.bucket, Key: key }));
        if (!result.Body) throw new Error("Empty response");
        return { body: result.Body, contentType: result.ContentType, sizeBytes: result.ContentLength };
      } catch { throw new NeonStorageError("READ_FAILED"); }
    },
    async signedReadUrl(key: string, expiresIn = 300) {
      if (!keyInfo(key) || !Number.isInteger(expiresIn) || expiresIn < 1 || expiresIn > 3600) throw new NeonStorageError("INVALID_INPUT");
      try { return await sign(s3, new GetObjectCommand({ Bucket: config.bucket, Key: key }), { expiresIn }); }
      catch { throw new NeonStorageError("READ_FAILED"); }
    },
  };
}
