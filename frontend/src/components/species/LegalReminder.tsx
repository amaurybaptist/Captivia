'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { countryName } from '@/lib/country';
import { useHomeCountry } from '@/lib/home-country';
import { reminderOf, type LegislationItem } from '@/lib/legislation';
import { speciesPath } from '@/lib/platform';

/**
 * Rappel au choix d'une espèce dont la détention est interdite, soumise à autorisation ou à
 * déclaration dans le pays de la personne. Il informe : il ne bloque rien, et une panne le tait.
 */
export function LegalReminder({ speciesId }: { speciesId: number }) {
  const t = useTranslations('species.law');
  const locale = useLocale();
  const [country] = useHomeCountry(locale);
  const key = `${speciesId}:${country}`;
  const [found, setFound] = useState<{ key: string; items: LegislationItem[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .getSpeciesLegislation(String(speciesId), country)
      .then((data: { editorial?: LegislationItem[] } | null) => {
        if (!cancelled) setFound({ key, items: data?.editorial ?? [] });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [speciesId, country, key]);

  const reminder = found?.key === key ? reminderOf(found.items) : null;
  if (!reminder) return null;
  const { item, regime } = reminder;
  return (
    <p role="status" className="m-0 max-w-prose border-l-2 border-warn pl-3 text-ui text-ink">
      {t(`reminder.${regime}`, { country: item.country.includes('-') ? t(`region.${item.country}`) : countryName(item.country, locale) })} {t('reminder.note')}{' '}
      <Link href={`${speciesPath(speciesId)}#legislation`} className="text-accent-text underline decoration-1 underline-offset-2">
        {t('reminder.link')}
      </Link>
    </p>
  );
}
