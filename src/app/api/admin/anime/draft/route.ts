import { NextResponse } from 'next/server';
import { requireAdminRole } from '@/lib/server-auth';
import { prisma } from '@/lib/prisma';
import { AnimeStatus, AnimeType } from '@prisma/client';
export async function POST(req: Request) {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;
  try {
    const value = await req.json();
    if (typeof value?.title !== 'string' || !value.title.trim() || value.title.length > 500 ||
        !['Movie', 'TV', 'Drama'].includes(value.type)) return NextResponse.json({ error: 'Invalid draft' }, { status: 400 });
    const anime = await prisma.anime.create({ data: {
      title: value.title.trim(), type: value.type as AnimeType, status: AnimeStatus.Upcoming, isPublished: false,
    }, select: { id: true } });
    return NextResponse.json({ id: anime.id }, { status: 201 });
  } catch { return NextResponse.json({ error: 'Draft creation failed' }, { status: 500 }); }
}
