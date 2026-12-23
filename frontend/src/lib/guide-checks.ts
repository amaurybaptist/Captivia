/**
 * Listes de matériel cochées, gardées sur l'appareil. Une clé par guide ; celle d'une espèce de
 * l'atelier est commune au guide et à l'atelier, qui montrent la même liste.
 */
const PREFIX = 'captivia.guide-checks.';
const CHANGE = 'captivia:guide-checks';
const MAX_CODES = 100;
const NONE: readonly string[] = [];

/** Dernière lecture : même référence tant que rien n'a changé, et repli quand le stockage est bloqué. */
const memory = new Map<string, { raw: string | null; codes: readonly string[] | null }>();

export const workshopChecksKey = (habitatSpeciesId: string) => `atelier-${habitatSpeciesId}`;

function parse(raw: string | null): readonly string[] | null {
  try {
    const parsed: unknown = raw === null ? null : JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return [...new Set(parsed.filter((code): code is string => typeof code === 'string' && /^[\w-]{1,48}$/.test(code)))].slice(0, MAX_CODES);
  } catch {
    return null;
  }
}

/** `null` : aucune liste gardée sous cette clé (à distinguer d'une liste entièrement décochée). */
export function storedChecks(key: string): readonly string[] | null {
  const known = memory.get(key);
  let raw: string | null;
  try {
    raw = localStorage.getItem(PREFIX + key);
  } catch {
    return known?.codes ?? null;
  }
  if (known && known.raw === raw) return known.codes;
  const codes = parse(raw);
  memory.set(key, { raw, codes });
  return codes;
}

/** Référence stable d'une lecture à l'autre, comme l'attend `useSyncExternalStore`. */
export const readChecks = (key: string): readonly string[] => storedChecks(key) ?? NONE;
export const noChecks = (): readonly string[] => NONE;

export function writeChecks(key: string, codes: readonly string[]): void {
  const kept = codes.slice(0, MAX_CODES);
  let raw: string | null = JSON.stringify(kept);
  try {
    localStorage.setItem(PREFIX + key, raw);
  } catch {
    raw = null;
  }
  memory.set(key, { raw, codes: kept });
  window.dispatchEvent(new Event(CHANGE));
}

export function subscribeChecks(callback: () => void): () => void {
  window.addEventListener(CHANGE, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(CHANGE, callback);
    window.removeEventListener('storage', callback);
  };
}
