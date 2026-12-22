import type { WhoAmICopy } from './i18n';
import { TOTAL_CLUES, type Result } from './engine';

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? `{${name}}`));

/** Phrase du résultat : « Trouvé avec 3 indices sur 7 ». */
export function resultLine(result: Result, copy: WhoAmICopy): string {
  const template = !result.found
    ? copy.share.missed
    : result.clues === 1
      ? copy.share.foundOne
      : copy.share.found;
  return fill(template, { clues: result.clues, total: result.total ?? TOTAL_CLUES });
}

/**
 * Texte à partager. Il ne contient ni le nom, ni les indices, ni les réponses essayées : seulement
 * le numéro du jour et le nombre d'indices. `number` est absent pour une partie libre.
 */
export function shareText(
  result: Result,
  copy: WhoAmICopy,
  { number, url }: { number?: number; url?: string } = {},
): string {
  const title = number === undefined ? copy.share.freeTitle : fill(copy.share.title, { number });
  const dots = '●'.repeat(result.clues) + '○'.repeat((result.total ?? TOTAL_CLUES) - result.clues);
  return [title, resultLine(result, copy), dots, url].filter(Boolean).join('\n');
}
