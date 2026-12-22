'use client';

import { useEffect, useState } from 'react';
import { hiddenMediaObjectUrl, isAllowedMediaUrl } from '@/lib/community';

/**
 * Adresse affichable d'une image publiée : la sienne si elle est publique, une copie locale demandée
 * à l'API avec la session si le contenu est masqué. Null : silhouette (en attente, ou refusée).
 */
export function useMediaSource(url: string | null, { hidden, token }: { hidden: boolean; token: string }): string | null {
  const [copy, setCopy] = useState<{ url: string; objectUrl: string } | null>(null);

  useEffect(() => {
    if (!hidden || !url) return;
    let cancelled = false;
    let created: string | null = null;
    hiddenMediaObjectUrl(token, url)
      .then((objectUrl) => {
        created = objectUrl;
        if (cancelled) URL.revokeObjectURL(objectUrl);
        else setCopy({ url, objectUrl });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [hidden, url, token]);

  if (hidden) return copy && copy.url === url ? copy.objectUrl : null;
  return isAllowedMediaUrl(url) ? url : null;
}
