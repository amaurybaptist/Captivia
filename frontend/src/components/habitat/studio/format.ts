/** Mise en forme des quantités de l'atelier dans la langue de l'écran. */
import { formatRange } from '@/lib/units';
import { roundQuantity } from '@/lib/habitat/studio/sizing';
import type { Dimensions, Quantity } from '@/lib/habitat/studio/types';

const NBSP = ' ';

/** « 25–50 W », « 12 kg » ; les unités de durée et d'effectif sont traduites par l'appelant. */
export function formatQuantity(locale: string, quantity: Quantity, unitLabel: string = quantity.unit): string {
  const nf = new Intl.NumberFormat(locale, { maximumFractionDigits: quantity.unit === 'sg' ? 3 : 1 });
  const min = roundQuantity(quantity.min, quantity.unit);
  const max = roundQuantity(quantity.max, quantity.unit);
  const body = min === max ? nf.format(min) : `${nf.format(min)}–${nf.format(max)}`;
  return `${body}${NBSP}${unitLabel}`;
}

export const formatDimensions = (locale: string, d: Dimensions) => {
  const nf = new Intl.NumberFormat(locale);
  return `${nf.format(d.width)} × ${nf.format(d.depth)} × ${nf.format(d.height)}${NBSP}cm`;
};

/** Hébergeurs de fichiers dont le nom ne dit pas qui publie. */
const PUBLISHERS: Record<string, string> = { 'static1.squarespace.com': 'FBH (PDF)' };

/** « reptifiles.com » : la source se lit avant de l'ouvrir. */
export function sourceHost(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return PUBLISHERS[host] ?? host;
  } catch {
    return url;
  }
}

/** Plage d'un réglage : « 24–26 °C », « ≥ 50 % » si seule la borne basse est publiée, « ≤ 35 °C » pour la haute. */
export function formatNeed(locale: string, min: number | null | undefined, max: number | null | undefined, unit = ''): string | null {
  const text = formatRange(locale, min, max, unit)?.trim() ?? null;
  if (text === null) return null;
  if (max === null || max === undefined) return `≥${NBSP}${text}`;
  if (min === null || min === undefined) return `≤${NBSP}${text}`;
  return text;
}
