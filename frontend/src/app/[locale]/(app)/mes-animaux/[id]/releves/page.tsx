'use client';

import { useParams } from 'next/navigation';
import ReadingsView from './ReadingsView';

/** Web : /<locale>/mes-animaux/<id>/releves. App mobile : voir mobile/app/[locale]/(app)/mes-animaux/releves. */
export default function AnimalReadingsPage() {
  const { id } = useParams<{ id: string }>();
  return <ReadingsView id={id} />;
}
