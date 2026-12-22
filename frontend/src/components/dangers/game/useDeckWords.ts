'use client';

import { useTranslations } from 'next-intl';
import { itemOf, type GameCard } from '@/lib/dangers/game';
import { dangerLocale } from '@/lib/dangers/data';
import type { DangerGroup } from '@/lib/dangers/groups';
import type { DangerTexts } from '../texts';
import { useDangerWords } from '../useDangerWords';

/** Les mots d'une carte : son nom dans la langue et la phrase qui dit pourquoi. */
export function useDeckWords(group: DangerGroup, texts: DangerTexts, locale: string) {
  const t = useTranslations('dangerGame');
  const { among, and } = useDangerWords();
  const language = dangerLocale(locale);
  const list = new Intl.ListFormat(locale, { type: 'conjunction' });
  return {
    name: (card: GameCard) => card.item.names[language],
    why: (card: GameCard): string => {
      if (card.level !== 'safe_small') {
        const general = itemOf(card.item.id)?.signs.filter(({ groups }) => groups.length === 0).flatMap(({ signs }) => signs) ?? [];
        const signs = card.signs.length ? card.signs : general;
        const words = list.format([...new Set(signs)].slice(0, 4).map((sign) => texts.signs[sign]).filter(Boolean));
        if (words) return card.signs.length ? t('why.named', { among: among([group]), signs: words }) : t('why.general', { signs: words });
      }
      return t(`why.${card.level}`, { animal: and([group]) });
    },
  };
}
