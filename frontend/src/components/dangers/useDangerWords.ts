'use client';

import { useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { ShownLevel } from '@/lib/dangers/data';
import type { DangerGroup } from '@/lib/dangers/groups';

/** Phrases de niveau : « Dangereux pour le chien et le chat ». */
export function useDangerWords() {
  const t = useTranslations('dangers');
  const locale = useLocale();
  return useMemo(() => {
    const list = (type: 'conjunction' | 'disjunction') => {
      const format = new Intl.ListFormat(locale, { type });
      return (groups: readonly DangerGroup[]) => format.format(groups.map((group) => t(`target.${group}`)));
    };
    const and = list('conjunction');
    const or = list('disjunction');
    return { and, or, answer: (level: ShownLevel, groups: readonly DangerGroup[]) => t(`answer.${level}`, { animal: and(groups) }) };
  }, [locale, t]);
}
