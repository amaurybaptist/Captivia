'use client';

import { useEffect } from 'react';

/** Titre d'onglet d'une page dont le nom n'est connu qu'après le chargement (fiche d'un animal). */
export function useDocumentTitle(title: string | null | undefined) {
  useEffect(() => {
    if (title) document.title = `${title} · Captivia`;
  }, [title]);
}
