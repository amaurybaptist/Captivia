'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import ReadingsView from '@/app/[locale]/(app)/mes-animaux/[id]/releves/ReadingsView';

function ReadingsFromQuery() {
  const id = useSearchParams().get('id') ?? '';
  return <ReadingsView key={id} id={id} />;
}

/** App mobile : /<locale>/mes-animaux/releves?id=<id> rend la page web /<locale>/mes-animaux/<id>/releves. */
export default function MobileReadingsPage() {
  return (
    <Suspense fallback={null}>
      <ReadingsFromQuery />
    </Suspense>
  );
}
