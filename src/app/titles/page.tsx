import { Suspense } from 'react';
import Catalogue from '@/components/public/Catalogue';

export default function TitlesPage() {
  return <Suspense fallback={<div className="ms-empty" role="status">Loading catalogue…</div>}><Catalogue browseOnly /></Suspense>;
}
