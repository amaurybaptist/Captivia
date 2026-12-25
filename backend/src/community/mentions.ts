import { HANDLE_MAX_LENGTH, HANDLE_MIN_LENGTH } from './community.constants';

/** « @ » précédé d'une lettre, d'un point ou d'une barre : adresse e-mail ou chemin, pas une mention. */
const MENTION = /(?<![\p{L}\p{N}_.@/])@([A-Za-z0-9_.]+)/gu;

/**
 * Pseudos mentionnés dans un texte (`@pseudo`), en minuscules, sans doublon, dans l'ordre. Le point
 * d'une fin de phrase n'en fait pas partie (« merci @lea. »).
 */
export function mentionedKeys(text: string): string[] {
  const keys = [...text.matchAll(MENTION)]
    .map(([, raw]) => raw.replace(/^[._]+|[._]+$/g, '').toLowerCase())
    .filter(
      (key) =>
        key.length >= HANDLE_MIN_LENGTH && key.length <= HANDLE_MAX_LENGTH,
    );
  return [...new Set(keys)];
}
