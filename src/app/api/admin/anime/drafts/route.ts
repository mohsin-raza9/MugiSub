import { NextResponse } from 'next/server';
import { requireAdminRole } from '@/lib/server-auth';
import { listAbandonedAnimeDrafts, cleanAnimeDrafts } from '@/lib/anime-draft-cleanup';

export async function GET() {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;
  try { return NextResponse.json({ drafts: await listAbandonedAnimeDrafts() }, { headers: { 'Cache-Control': 'private, no-store' } }); }
  catch { return NextResponse.json({ error: 'Could not list abandoned drafts' }, { status: 500 }); }
}
export async function POST(req: Request) {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;
  const body = await req.json().catch(() => null);
  if (!Array.isArray(body?.ids) || !body.ids.length || body.ids.length > 100 || body.ids.some((id: unknown) => typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id))) {
    return NextResponse.json({ error: 'Provide draft IDs' }, { status: 400 });
  }
  return NextResponse.json({ results: await cleanAnimeDrafts(body.ids) }, { headers: { 'Cache-Control': 'private, no-store' } });
}