import type { Metadata } from 'next';
import { Suspense } from 'react';
import Catalogue from '@/components/public/Catalogue';

export const metadata: Metadata = { title: 'Discover subtitles', description: 'Search MugiSub for titles and discover available subtitles by language and episode.' };

export default function Home() {
  return <Suspense fallback={<div className="ms-empty" role="status">Loading catalogue…</div>}><Catalogue /></Suspense>;
}
