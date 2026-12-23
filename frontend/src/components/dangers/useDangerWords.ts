'use client';

import { createContext, use, useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { isDisputed, type DangerItem, type ShownLevel } from '@/lib/dangers/data';
import type { DangerGroup } from '@/lib/dangers/groups';

/** Phrases de niveau : « Dangereux pour le chien et le chat ». À préparer une fois, en tête de page. */
export function useMakeDangerWords() {
  const t = useTranslations('dangers');
  const locale = useLocale();
  return useMemo(() => {
    const list = (type: 'conjunction' | 'disjunction') => {
      const format = new Intl.ListFormat(locale, { type });
      return (groups: readonly DangerGroup[]) => format.format(groups.map((group) => t(`target.${group}`)));
    };
    const and = list('conjunction');
    const or = list('disjunction');
    const joined = new Intl.ListFormat(locale, { type: 'conjunction' });
    const among = (groups: readonly DangerGroup[]) => joined.format(groups.map((group) => t(`among.${group}`)));
    return {
      t,
      and,
      or,
      /** « chez le chien et chez le chat ». */
      among,
      /** « Dangereux pour le chien ». Une petite quantité admise ne vaut que pour l'espèce de rongeur dont parle la source : on la nomme. */
      answer: (level: ShownLevel, groups: readonly DangerGroup[], item?: DangerItem) => {
        const reassuring = level === 'safe' || level === 'safe_small';
        const names = groups.flatMap((group) => (group === 'rodent' && reassuring && item?.subjects ? item.subjects.map((name) => t(`rodents.${name}`)) : [t(`target.${group}`)]));
        return t(`answer.${level}`, { animal: joined.format(names) });
      },
      /** « Sources en désaccord pour le chat », ou rien. */
      dispute: (item: DangerItem, groups: readonly DangerGroup[]) => {
        const disputed = groups.filter((group) => isDisputed(item, group));
        return disputed.length > 0 ? t('disputed', { animal: and(disputed) }) : null;
      },
    };
  }, [locale, t]);
}

/** Partagées par la page : les préparer dans chacune des 252 lignes retardait la réponse de plusieurs secondes sur un téléphone lent. */
export const DangerWords = createContext<ReturnType<typeof useMakeDangerWords> | null>(null);

export function useDangerWords() {
  const words = use(DangerWords);
  if (!words) throw new Error('useDangerWords : <DangerWords> manque au-dessus.');
  return words;
}
