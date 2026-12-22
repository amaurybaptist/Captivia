'use client';

import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { isGbifKey, pickSpeciesPhoto, type SpeciesPhoto } from '@/lib/species';
import { curatedSpeciesPhoto } from '@/content/species-photos';

/**
 * Photo d'une espèce (GET /species/:id/media), mise en cache pour la session : une vignette de
 * la recherche et la fiche ouverte ensuite partagent la même requête. Une erreur vaut « pas de
 * photo » (silhouette) : l'illustration n'empêche jamais la lecture de la fiche.
 */
const cache = new Map<string, Promise<SpeciesPhoto | null>>();

export interface SpeciesPhotoTaxonomy {
  latin: string;
  commonNameFr?: string;
}

export function loadSpeciesPhoto(id: string | number, taxonomy?: SpeciesPhotoTaxonomy): Promise<SpeciesPhoto | null> {
  const key = taxonomy ? `${id}:${taxonomy.latin}:${taxonomy.commonNameFr ?? ''}` : String(id);
  let pending = cache.get(key);
  if (!pending) {
    const curated = taxonomy ? curatedSpeciesPhoto(taxonomy.latin, taxonomy.commonNameFr) : null;
    pending = curated
      ? Promise.resolve(curated)
      : !isGbifKey(Number(id))
        ? Promise.resolve(null)
        : api.getMedia(String(id)).then((media) => pickSpeciesPhoto(media)).catch(() => null);
    cache.set(key, pending);
  }
  return pending;
}

export type SpeciesPhotoState = { status: 'loading' } | { status: 'ready'; photo: SpeciesPhoto | null };

/** `enabled` à faux tant que la vignette n'approche pas de l'écran : aucune requête inutile. */
export function useSpeciesPhoto(id: string | number | null, enabled = true, taxonomy?: SpeciesPhotoTaxonomy): SpeciesPhotoState {
  const key = id === null ? null : String(id);
  const [result, setResult] = useState<{ key: string; photo: SpeciesPhoto | null } | null>(null);
  const latin = taxonomy?.latin ?? '';
  const commonNameFr = taxonomy?.commonNameFr ?? '';
  // Photo du site : connue sans requête, donc déjà dans le HTML du serveur.
  const curated = useMemo(() => (latin ? curatedSpeciesPhoto(latin, commonNameFr || undefined) : null), [latin, commonNameFr]);
  const resultKey = `${key}:${latin}:${commonNameFr}`;

  useEffect(() => {
    if (!key || !enabled || curated) return;
    let cancelled = false;
    loadSpeciesPhoto(key, latin ? { latin, commonNameFr: commonNameFr || undefined } : undefined).then((photo) => {
      if (!cancelled) setResult({ key: resultKey, photo });
    });
    return () => {
      cancelled = true;
    };
  }, [key, enabled, curated, latin, commonNameFr, resultKey]);

  if (curated) return { status: 'ready', photo: curated };
  return result && result.key === resultKey ? { status: 'ready', photo: result.photo } : { status: 'loading' };
}
