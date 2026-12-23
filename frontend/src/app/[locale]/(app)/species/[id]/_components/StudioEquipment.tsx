'use client';

import { useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { formatDimensions, sourceHost } from '@/components/habitat/studio/format';
import { useQuantityLabel } from '@/components/habitat/studio/quantity-label';
import { BuyLink, BuyNote } from '@/components/shop/BuyLinks';
import { Link } from '@/i18n/navigation';
import { buildChecklist } from '@/lib/habitat/studio/checklist';
import { computeSizing, startingDimensions } from '@/lib/habitat/studio/sizing';
import { getHabitatSpecies, HABITAT_RULES } from '@/lib/habitat/studio/species';
import { studioAisle, studioTerm } from '@/lib/shop/terms';
import { EquipmentLine, EquipmentList } from './EquipmentList';
import { SourceNote } from './parts';

/** Matériel d'une espèce de l'atelier, aux quantités de la taille sur laquelle il s'ouvre. */
export default function StudioEquipment({ id }: { id: string }) {
  const items = useTranslations('habitatStudio.items');
  const checklist = useTranslations('habitatStudio.checklist');
  const buy = useTranslations('store.buy');
  const locale = useLocale();
  const quantityLabel = useQuantityLabel();
  const species = getHabitatSpecies(id);
  const plan = useMemo(() => {
    if (!species) return null;
    const size = startingDimensions(species);
    // « Avant son arrivée » (essai à vide, vétérinaire) : des étapes, pas du matériel.
    const entries = buildChecklist(species, computeSizing(species, size, HABITAT_RULES), HABITAT_RULES).filter(({ group }) => group !== 'before');
    return { size, entries };
  }, [species]);
  if (!species || !plan) return null;
  const aisle = studioAisle(species);
  // Une adresse par site : l'atelier donne la source de chaque ligne.
  const sources = [...new Map(plan.entries.flatMap((entry) => (entry.source ? [[sourceHost(entry.source), entry.source] as const] : []))).values()];
  return (
    <>
      <p className="m-0 text-ui text-ink-2">{buy('studioSize', { size: formatDimensions(locale, plan.size) })}</p>
      <EquipmentList>
        {plan.entries.map((entry) => {
          const label = items(`${entry.code}.name`);
          const amount = [quantityLabel(entry), entry.required ? null : checklist('optional')].filter(Boolean).join(' · ');
          return (
            <EquipmentLine key={entry.code} label={label} amount={amount}>
              <BuyLink term={studioTerm(species, entry.code, entry.details)} item={label} aisle={aisle} />
            </EquipmentLine>
          );
        })}
      </EquipmentList>
      <p className="m-0 text-ui">
        <Link href={`/habitat?espece=${id}`} className="inline-flex min-h-6 items-center text-accent-text underline underline-offset-2 pointer-coarse:min-h-11">
          {buy('studioList')}
        </Link>
      </p>
      <BuyNote aisle={aisle} />
      <SourceNote sources={sources} />
    </>
  );
}
