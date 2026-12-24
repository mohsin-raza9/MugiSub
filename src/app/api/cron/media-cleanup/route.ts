import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { processExpiredUploadIntents, processMediaCleanupJobs } from '@/lib/media-object-cleanup-worker';

function authorized(request: Request, secret = process.env.CRON_SECRET) {
  if (!secret || secret.length < 16 || /[\r\n]/.test(secret)) return false;
  const authorization = request.headers.get('authorization') || '';
  if (!authorization.startsWith('Bearer ')) return false;
  const supplied = Buffer.from(authorization.slice(7), 'utf8');
  const expected = Buffer.from(secret, 'utf8');
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function summarize(results: { status: string }[]) {
  return {
    processed: results.length,
    cleaned: results.filter(result => result.status === 'cleaned' || result.status === 'deleted').length,
    preserved: results.filter(result => result.status === 'active_reference_preserved').length,
    retryScheduled: results.filter(result => result.status === 'retry_scheduled').length,
    claimedElsewhere: results.filter(result => result.status === 'claimed_elsewhere').length,
  };
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }
  try {
    const expired = await processExpiredUploadIntents();
    const cleanup = await processMediaCleanupJobs();
    return NextResponse.json({ success: true, expiredUploadIntents: summarize(expired), objectCleanup: summarize(cleanup) }, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json({ error: 'Cleanup processing failed' }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
  }
}
