import { redirect } from 'next/navigation';
import { getSafeAuthRedirect } from '@/lib/safe-redirect';

export default async function RegisterAlias({ searchParams }: { searchParams: Promise<{ redirect?: string | string[]; callbackUrl?: string | string[] }> }) {
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;
  const destination = getSafeAuthRedirect(first(params.redirect), first(params.callbackUrl), 'https://mugisub.local');
  const query = new URLSearchParams({ mode: 'register' });
  if (destination !== '/') query.set('redirect', destination);
  redirect(`/auth?${query.toString()}`);
}
