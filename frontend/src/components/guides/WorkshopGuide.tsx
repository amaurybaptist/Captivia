'use client';

import { useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ExternalLink } from '@/components/ui';
import { conditionRows, publishedSize } from '@/components/habitat/studio/conditions';
import { formatDimensions, sourceHost } from '@/components/habitat/studio/format';
import { useQuantityLabel } from '@/components/habitat/studio/StudioChecklist';
import { BuyLink, BuyNote } from '@/components/shop/BuyLinks';
import { workshopChecksKey } from '@/lib/guide-checks';
import type { GuideCategory } from '@/lib/guides';
import { buildChecklist } from '@/lib/habitat/studio/checklist';
import { computeSizing, startingDimensions } from '@/lib/habitat/studio/sizing';
import { HABITAT_RULES } from '@/lib/habitat/studio/species';
import type { HabitatSpecies } from '@/lib/habitat/studio/types';
import { studioAisle, studioTerm } from '@/lib/shop/terms';
import { GuideChecklist } from './GuideChecklist';

/** Milieu de vie connu de l'atelier : il répond à la place de la taxonomie (eau douce ou eau de mer). */
export function workshopCategory(species: Pick<HabitatSpecies, 'group' | 'layout'>, taxonomy: GuideCategory | null): GuideCategory | null {
  if (species.group === 'fish') return species.layout === 'marine' ? 'marine' : 'freshwater';
  return taxonomy;
}

/**
 * Guide d'une espèce connue de l'atelier d'habitat. Tailles, réglages et liste viennent des mêmes données
 * et des mêmes calculs que `/habitat`, à la taille sur laquelle l'atelier s'ouvre : jamais deux chiffres
 * différents pour le même animal.
 */
export function WorkshopGuide({ species }: { species: HabitatSpecies }) {
  const t = useTranslations('guides');
  const studio = useTranslations('habitatStudio');
  const locale = useLocale();
  const quantityLabel = useQuantityLabel();
  const { size, sizing, checklist } = useMemo(() => {
    const start = startingDimensions(species);
    const computed = computeSizing(species, start, HABITAT_RULES);
    return { size: start, sizing: computed, checklist: buildChecklist(species, computed, HABITAT_RULES) };
  }, [species]);
  const sizes = [
    { key: 'useRecommended', reference: species.recommended },
    { key: 'useMinimum', reference: species.minimum },
  ].flatMap(({ key, reference }) => (reference ? [{ key, reference }] : []));
  const hosts = [...new Map(species.sources.map((url) => [sourceHost(url), url])).entries()].slice(0, 5);

  return (
    <div className="grid gap-8">
      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
        <section aria-labelledby="guide-sizes" className="grid content-start gap-3">
          <h3 id="guide-sizes" className="m-0 text-h3">
            {t('workshop.sizes')}
          </h3>
          {sizes.length > 0 ? (
            <dl className="guide-facts">
              {sizes.map(({ key, reference }) => (
                <div key={key}>
                  <dt>{studio(`dimensions.${key}`)}</dt>
                  <dd>
                    <span className="font-mono">{publishedSize(locale, reference, (side) => studio(`dimensions.${side}`))}</span>
                    <span className="block text-meta text-ink-2">
                      {t('workshop.forCount', { count: reference.forCount })}
                      {' · '}
                      <ExternalLink href={reference.source} className="underline underline-offset-2">{sourceHost(reference.source)}</ExternalLink>
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="m-0 text-ink-2">{t('workshop.noSize')}</p>
          )}
        </section>
        <section aria-labelledby="guide-conditions" className="grid content-start gap-3">
          <h3 id="guide-conditions" className="m-0 text-h3">
            {studio('conditions.title')}
          </h3>
          <dl className="guide-facts">
            {conditionRows(locale, species, sizing.lightHours, studio('units.hoursPerDay')).map(([key, value]) => (
              <div key={key}>
                <dt>{studio(`conditions.${key}`)}</dt>
                <dd className="font-mono">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="m-0 text-meta text-ink-2">
            {studio('conditions.sources')}{' '}
            {hosts.map(([host, url], at) => (
              <span key={host}>
                {at > 0 ? ' · ' : ''}
                <ExternalLink href={url}>{host}</ExternalLink>
              </span>
            ))}
          </p>
        </section>
      </div>
      <section aria-labelledby="guide-checklist" className="grid content-start gap-3">
        <h3 id="guide-checklist" className="m-0 text-h3">
          {t('checklist')}
        </h3>
        <p className="m-0 text-ui text-ink-2">{t('workshop.quantities', { size: formatDimensions(locale, size) })}</p>
        <GuideChecklist
          wide
          storageKey={workshopChecksKey(species.id)}
          lines={checklist.map((entry) => ({
            code: entry.code,
            label: studio(`items.${entry.code}.name`),
            note: [quantityLabel(entry), entry.required ? null : studio('checklist.optional')].filter(Boolean).join(' · '),
            buy: <BuyLink term={studioTerm(species, entry.code, entry.details)} item={studio(`items.${entry.code}.name`)} aisle={studioAisle(species)} />,
          }))}
        />
        <BuyNote aisle={studioAisle(species)} />
      </section>
    </div>
  );
}
