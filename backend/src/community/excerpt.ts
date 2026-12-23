const EXCERPT_LENGTH = 140;

/** Début d'un texte sur une ligne ; null s'il est vide. */
export function excerpt(body: string): string | null {
  const text = body.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const chars = Array.from(text);
  return chars.length > EXCERPT_LENGTH
    ? `${chars.slice(0, EXCERPT_LENGTH - 1).join('')}…`
    : text;
}
