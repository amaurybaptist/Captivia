import { Transform } from 'class-transformer';

/** Caractères de contrôle, moitiés d'émoji et inversion du sens de lecture : jamais utiles. */
const CONTROL_CHARS =
  /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u{202A}-\u{202E}\u{2066}-\u{2069}]/gu;

/** Retire ces caractères, retours à la ligne gardés. */
export const cleanText = (text: string) =>
  text.replace(CONTROL_CHARS, (char) => (char === '\n' ? '\n' : ''));

/** Texte libre : retours à la ligne gardés (deux au plus), vide = `null`. */
export function FreeText() {
  return Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    return (
      cleanText(value.replace(/\r\n?/g, '\n'))
        .replace(/\n{3,}/g, '\n\n')
        .trim() || null
    );
  });
}

/** Texte d'une ligne (lieu, contact) : tout blanc devient une espace, vide = `null`. */
export function SingleLine() {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim() || null
      : value,
  );
}
