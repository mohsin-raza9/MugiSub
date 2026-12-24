import { pathToFileURL } from 'node:url';

/**
 * Staging-only admin HTTP harness. Credentials come from the caller's process
 * environment; this file deliberately does not load dotenv or read any files.
 * Run against a local app already connected to the isolated staging services.
 */
const APP_ORIGIN = 'http://localhost:3000';
const STORAGE_HOST = 'br-green-term-aotc3gts.storage.c-2.ap-southeast-1.aws.neon.tech';
const STORAGE_BUCKET = 'mugisub-test-media';

export class StagingCheckError extends Error {
  constructor(message) {
    super(message);
    this.name = 'StagingCheckError';
  }
}

function credentialsFromProcess() {
  const identifier = process.env.MUGISUB_STAGING_ADMIN_IDENTIFIER;
  const password = process.env.MUGISUB_STAGING_ADMIN_PASSWORD;
  if (!identifier?.trim() || !password) {
    throw new StagingCheckError(
      'Set MUGISUB_STAGING_ADMIN_IDENTIFIER and MUGISUB_STAGING_ADMIN_PASSWORD in the temporary process environment.',
    );
  }
  return { identifier: identifier.trim(), password };
}

function checkedPath(path) {
  if (typeof path !== 'string' || !path.startsWith('/api/') || path.startsWith('//')) {
    throw new StagingCheckError('The staging client accepts only local /api/ paths.');
  }
  const url = new URL(path, APP_ORIGIN);
  if (url.origin !== APP_ORIGIN || !url.pathname.startsWith('/api/')) {
    throw new StagingCheckError('The staging API target is not local.');
  }
  return url;
}

function applyCookies(jar, response) {
  for (const cookie of response.headers.getSetCookie()) {
    const pair = cookie.split(';', 1)[0];
    const separator = pair.indexOf('=');
    if (separator < 1) continue;
    const name = pair.slice(0, separator);
    if (/;|\s/.test(name)) continue;
    if (!pair.slice(separator + 1) || /(?:^|;)\s*max-age=0(?:;|$)/i.test(cookie)) jar.delete(name);
    else jar.set(name, pair.slice(separator + 1));
  }
}

export class StagingAdminSession {
  #cookies = new Map();
  #signedIn = false;

  async request(path, { method = 'GET', body } = {}) {
    const url = checkedPath(path);
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET') headers.Origin = APP_ORIGIN;
    if (this.#cookies.size) {
      headers.Cookie = [...this.#cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    }
    let response;
    try {
      response = await fetch(url, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'manual', signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new StagingCheckError('The local staging app did not respond.');
    }
    applyCookies(this.#cookies, response);
    return response;
  }

  async signIn() {
    const { identifier, password } = credentialsFromProcess();
    const isEmail = identifier.includes('@');
    const response = await this.request(
      isEmail ? '/api/auth/sign-in/email' : '/api/auth/sign-in/username',
      { method: 'POST', body: { [isEmail ? 'email' : 'username']: identifier, password, rememberMe: false } },
    );
    if (response.status !== 200 || !this.#cookies.size) {
      throw new StagingCheckError(`Staging admin login failed (HTTP ${response.status}).`);
    }
    this.#signedIn = true;
  }

  async verifySessionAndRole() {
    if (!this.#signedIn) throw new StagingCheckError('Sign in before checking the admin session.');
    const sessionResponse = await this.request('/api/auth/get-session');
    if (sessionResponse.status !== 200) {
      throw new StagingCheckError(`Session retrieval failed (HTTP ${sessionResponse.status}).`);
    }
    const session = await sessionResponse.json().catch(() => null);
    if (!session?.session || !['Developer', 'SuperAdmin'].includes(session.user?.role)) {
      throw new StagingCheckError('The login did not return an authorized admin session.');
    }
    const adminResponse = await this.request('/api/admin/anime/drafts');
    if (adminResponse.status !== 200) {
      throw new StagingCheckError(`Admin role check failed (HTTP ${adminResponse.status}).`);
    }
  }

  async startUpload({ kind, filename, bytes, ownerId, slot = 0 }) {
    if (!this.#signedIn) throw new StagingCheckError('Sign in before uploading.');
    if (!(bytes instanceof Uint8Array) || !bytes.length) throw new StagingCheckError('Upload bytes are required.');
    const response = await this.request('/api/admin/media/direct', {
      method: 'POST', body: { action: 'start', kind, filename, sizeBytes: bytes.length, ownerId, slot },
    });
    if (response.status !== 201) throw new StagingCheckError(`Upload start failed (HTTP ${response.status}).`);
    const upload = await response.json().catch(() => null);
    if (typeof upload?.intentId !== 'string' || typeof upload.url !== 'string' ||
        typeof upload.headers?.['Content-Type'] !== 'string') {
      throw new StagingCheckError('Upload start returned incomplete metadata.');
    }
    const url = new URL(upload.url);
    if (url.protocol !== 'https:' || url.hostname !== STORAGE_HOST ||
        !url.pathname.startsWith(`/${STORAGE_BUCKET}/`)) {
      throw new StagingCheckError('Signed upload URL does not target isolated staging storage.');
    }
    return upload;
  }

  async putUpload(upload, bytes) {
    // startUpload validates the storage target. Check again for callers using
    // the method directly, and never send the admin session cookie to storage.
    const url = new URL(upload.url);
    if (url.protocol !== 'https:' || url.hostname !== STORAGE_HOST ||
        !url.pathname.startsWith(`/${STORAGE_BUCKET}/`)) {
      throw new StagingCheckError('Signed upload URL does not target isolated staging storage.');
    }
    let response;
    try {
      response = await fetch(url, {
        method: 'PUT', headers: upload.headers, body: bytes,
        redirect: 'manual', signal: AbortSignal.timeout(120_000),
      });
    } catch {
      throw new StagingCheckError('Staging storage upload did not complete.');
    }
    if (!response.ok) throw new StagingCheckError(`Staging storage upload failed (HTTP ${response.status}).`);
  }

  async completeUpload(intentId, replaceAssetId) {
    if (!this.#signedIn) throw new StagingCheckError('Sign in before completing an upload.');
    const response = await this.request('/api/admin/media/direct', {
      method: 'POST', body: { action: 'complete', intentId, ...(replaceAssetId ? { replaceAssetId } : {}) },
    });
    if (response.status !== 201) throw new StagingCheckError(`Upload completion failed (HTTP ${response.status}).`);
    const result = await response.json().catch(() => null);
    if (typeof result?.asset?.id !== 'string' || typeof result.asset.url !== 'string') {
      throw new StagingCheckError('Upload completion returned incomplete asset metadata.');
    }
    return result.asset;
  }

  async upload(input) {
    const started = await this.startUpload(input);
    await this.putUpload(started, input.bytes);
    return this.completeUpload(started.intentId, input.replaceAssetId);
  }

  async replace(input, previousAssetId) {
    if (!previousAssetId) throw new StagingCheckError('The existing asset ID is required for replacement.');
    return this.upload({ ...input, replaceAssetId: previousAssetId });
  }

  async signOut() {
    if (!this.#signedIn) return;
    const response = await this.request('/api/auth/sign-out', { method: 'POST', body: {} });
    if (response.status !== 200) throw new StagingCheckError(`Staging admin logout failed (HTTP ${response.status}).`);
    this.#signedIn = false;
    const after = await this.request('/api/auth/get-session');
    const session = await after.json().catch(() => null);
    if (after.status !== 200 || session?.session) {
      throw new StagingCheckError('Session remained active after logout.');
    }
    this.#cookies.clear();
  }
}

export async function withStagingAdminSession(checks) {
  const client = new StagingAdminSession();
  try {
    await client.signIn();
    await client.verifySessionAndRole();
    return await checks(client);
  } finally {
    await client.signOut();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  withStagingAdminSession(async () => {
    console.log('PASS: staging admin login, session retrieval, and admin role');
  }).then(() => {
    console.log('PASS: staging admin logout');
  }).catch(error => {
    console.error(error instanceof StagingCheckError ? error.message : 'Staging admin check failed.');
    process.exitCode = 1;
  });
}
