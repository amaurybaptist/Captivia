'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';

/**
 * Jeton d'un lien reçu par e-mail (`?token=`) : gardé en mémoire puis retiré de l'adresse, pour ne
 * rester ni dans l'historique, ni dans l'en-tête Referer, ni dans les rapports d'erreur.
 */
export function useLinkToken(): string | null {
  const searchParams = useSearchParams();
  const [token] = useState<string | null>(() => searchParams.get('token'));

  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (!url.searchParams.has('token')) return;
      url.searchParams.delete('token');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    } catch {
      // Adresse illisible : le jeton reste en mémoire, la page fonctionne.
    }
  }, []);

  return token;
}
