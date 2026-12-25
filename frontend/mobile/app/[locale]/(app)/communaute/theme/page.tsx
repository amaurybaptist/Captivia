'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import CommunityTopicPage from '@/app/[locale]/(app)/communaute/theme/[id]/page';
import { useQueryRouteParams } from '@/lib/platform';

function FromQuery() {
  const params = useQueryRouteParams('id');
  // `key` : changer de id (même route, autre query) remonte la page au lieu de garder
  // l'état (données, formulaires) de la précédente.
  const value = useSearchParams().get('id') ?? '';
  return <CommunityTopicPage key={value} params={params} />;
}

/** App mobile : /<locale>/communaute/theme?id=<id> rend le thème web /<locale>/communaute/theme/<id>. */
export default function MobileCommunityTopicPage() {
  return (
    <Suspense fallback={null}>
      <FromQuery />
    </Suspense>
  );
}
