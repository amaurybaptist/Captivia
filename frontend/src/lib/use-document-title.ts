'use client';

import { useEffect } from 'react';

/**
 * Titre d'onglet posé par la page elle-même (nom d'un animal, « Aujourd'hui »). Le titre précédent
 * revient au départ, sauf si la page suivante a déjà mis le sien.
 */
export function useDocumentTitle(title: string | null | undefined) {
  useEffect(() => {
    if (!title) return;
    const own = `${title} · Captivia`;
    const previous = document.title;
    if (previous === own) return;
    document.title = own;
    // Next pose le titre des métadonnées après l'hydratation, parfois après cet effet.
    const observer = new MutationObserver(() => {
      if (document.title === previous) document.title = own;
    });
    observer.observe(document.head, { childList: true, characterData: true, subtree: true });
    return () => {
      observer.disconnect();
      if (document.title === own) document.title = previous;
    };
  }, [title]);
}
