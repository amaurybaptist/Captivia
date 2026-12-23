'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import ExpensesView from './ExpensesView';

/** `?animal=<id>` : arrivée depuis la fiche d'un animal, dont les dépenses sont déjà filtrées. */
function ExpensesFromQuery() {
  const animalId = useSearchParams().get('animal') ?? '';
  return <ExpensesView key={animalId} initialAnimalId={animalId} />;
}

export default function ExpensesPage() {
  return (
    <Suspense fallback={null}>
      <ExpensesFromQuery />
    </Suspense>
  );
}
