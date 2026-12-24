import { NextResponse } from 'next/server';
import { requireAdminRole } from '@/lib/server-auth';
import { processMediaCleanupJobs } from '@/lib/media-object-cleanup-worker';
export async function POST() {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;
  try { return NextResponse.json({ results: await processMediaCleanupJobs() }, { headers: { 'Cache-Control': 'private, no-store' } }); }
  catch { return NextResponse.json({ error: 'Cleanup worker failed' }, { status: 500 }); }
}
