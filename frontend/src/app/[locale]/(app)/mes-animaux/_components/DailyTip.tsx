'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { pickOfTheDay, speciesTips } from '@/lib/day';
import { speciesPath } from '@/lib/platform';
import { commonName, latinName, type SpeciesHealthSheet, type SpeciesSheet } from '@/lib/today';
import { Tip } from '@/components/ui';

interface Props {
  speciesId: number;
  species: SpeciesSheet | null | undefined;
  health: SpeciesHealthSheet | null;
  today: string;
  /** Nombre d'espèces qui se relaient : chacune avance d'un conseil quand son tour revient. */
  turn: number;
}

/** Un conseil sourcé par jour, tiré de la fiche de l'espèce. */
export function DailyTip({ speciesId, species, health, today, turn }: Props) {
  const t = useTranslations('today');
  const locale = useLocale();
  const tip = pickOfTheDay(speciesTips(species, health, locale), today, turn);
  if (!tip) return null;
  const name = commonName(species, locale) ?? latinName(species) ?? '';
  return (
    <Tip label={t('tipLabel')} source={<Link href={speciesPath(speciesId)}>{t('tipSource', { species: name })}</Link>}>
      {tip.kind === 'prevention'
        ? t('tipPrevention', { topic: tip.topic, text: tip.text })
        : tip.temperature && tip.humidity
          ? t('tipHabitat', { temperature: tip.temperature, humidity: tip.humidity })
          : tip.temperature
            ? t('tipTemperature', { temperature: tip.temperature })
            : t('tipHumidity', { humidity: tip.humidity ?? '' })}
    </Tip>
  );
}
