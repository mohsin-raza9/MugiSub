import { NextResponse } from 'next/server';
import { requireAdminRole } from '@/lib/server-auth';

// Multipart formData() materializes the complete file in memory. New clients
// must use the raw-body streaming endpoint, which carries metadata in headers.
export async function POST() {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;
  return NextResponse.json(
    { error: 'Multipart uploads are no longer supported. Use the streaming upload endpoint.' },
    { status: 415, headers: { 'Cache-Control': 'no-store' } },
  );
}
