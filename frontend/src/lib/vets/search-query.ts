/** Raccourci de recherche, sans charger l'annuaire dans le cadre global de l'application. */
export function normalizeVetText(value: string): string {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** null : autre recherche ; chaîne vide : ouvrir l'annuaire ; sinon la localité à chercher. */
export function vetSearchQuery(value: string): string | null {
  const clean = normalizeVetText(value);
  const match = /^(?:veterinaires?|veterinarios?|veterinarie?|veterinari|vets?|veterinarians?|tierarzt(?:e)?|tierarzte|dierenarts(?:en)?)(?:\s+|$)/u.exec(clean);
  if (!match) return null;
  // On préserve les accents et la casse de la localité saisie.
  const rest = value.trim().replace(/^[\p{L}\p{M}]+[\s,.:;-]*/u, '').trim();
  return rest.replace(/^(?:a|à|in|en|em|bei|near|près de)\s+/iu, '').trim().slice(0, 100);
}

export const vetDirectoryPath = (query: string) => query ? `/veterinaires?q=${encodeURIComponent(query)}` : '/veterinaires';
