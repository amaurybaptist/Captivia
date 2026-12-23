'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Badge, ExternalLink } from '@/components/ui';
import { BuyLink } from '@/components/shop/BuyLinks';
import { CHECKLIST_GROUPS, type ChecklistEntry, type HabitatSpecies } from '@/lib/habitat/studio/types';
import { studioAisle, studioTerm } from '@/lib/shop/terms';
import { formatQuantity, sourceHost } from './format';

export interface StudioChecklistProps {
  species: Pick<HabitatSpecies, 'group' | 'layout'>;
  entries: ChecklistEntry[];
  checked: ReadonlySet<string>;
  numbers: ReadonlyMap<string, number>;
  onToggle: (code: string) => void;
  onShow: (itemId: string) => void;
}

export function useQuantityLabel() {
  const t = useTranslations('habitatStudio');
  const locale = useLocale();
  return (entry: Pick<ChecklistEntry, 'quantity' | 'count'>): string | null => {
    if (!entry.quantity) return entry.count && entry.count > 1 ? `${entry.count} ×` : null;
    const { unit } = entry.quantity;
    const label = unit === 'weeks' || unit === 'animals' || unit === 'months' ? t(`units.${unit}`) : unit === 'h' ? t('units.hoursPerDay') : unit === 'L/h' ? 'L/h' : unit;
    const text = formatQuantity(locale, entry.quantity, label);
    return entry.count && entry.count > 1 ? `${entry.count} × ${text}` : text;
  };
}

/** La liste complète, par rayon : à cocher au fil des achats, avec la raison et la source de chaque ligne. */
export function StudioChecklist({ species, entries, checked, numbers, onToggle, onShow }: StudioChecklistProps) {
  const t = useTranslations('habitatStudio');
  const quantityLabel = useQuantityLabel();
  return (
    <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
      {CHECKLIST_GROUPS.map((group) => {
        const lines = entries.filter((entry) => entry.group === group);
        if (lines.length === 0) return null;
        return (
          <section key={group} aria-labelledby={`habitat-group-${group}`} className="break-inside-avoid">
            <h3 id={`habitat-group-${group}`} className="m-0 border-b border-ink pb-2 text-h4">
              {t(`groups.${group}`)}
            </h3>
            <ul className="m-0 list-none p-0">
              {lines.map((entry) => {
                const number = entry.sceneItemId ? numbers.get(entry.sceneItemId) : undefined;
                const quantity = quantityLabel(entry);
                const id = `habitat-item-${entry.code}`;
                return (
                  <li key={entry.code} className="grid grid-cols-[2.75rem_minmax(0,1fr)] border-b border-line py-2.5">
                    <span className="grid min-h-11 place-items-start pt-0.5">
                      <input id={id} type="checkbox" checked={checked.has(entry.code)} onChange={() => onToggle(entry.code)} className="size-6" aria-describedby={`${id}-why`} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <label htmlFor={id} className="text-body font-medium text-ink">
                          {number !== undefined ? <span aria-hidden="true" className="mr-2 hidden font-mono text-accent-text print:inline">{number}</span> : null}
                          {t(`items.${entry.code}.name`)}
                        </label>
                        {quantity ? <span className="font-mono text-ui text-ink">{quantity}</span> : null}
                      </div>
                      <p id={`${id}-why`} className="m-0 mt-0.5 text-ui text-ink-2">
                        {t(`items.${entry.code}.why`)}
                        {entry.details?.length ? ` ${t('checklist.choices', { list: entry.details.map((code) => t(`substrates.${code}`)).join(', ') })}` : ''}
                      </p>
                      <p className="m-0 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-ink-2">
                        {!entry.required ? <Badge>{t('checklist.optional')}</Badge> : null}
                        <BuyLink term={studioTerm(species, entry.code, entry.details)} item={t(`items.${entry.code}.name`)} aisle={studioAisle(species)} />
                        {number !== undefined && entry.sceneItemId ? (
                          <button type="button" onClick={() => onShow(entry.sceneItemId!)} className="noprint inline-flex min-h-6 items-center text-accent-text underline underline-offset-2 pointer-coarse:min-h-11">
                            {t('checklist.showInScene', { number })}
                          </button>
                        ) : null}
                        {entry.source ? (
                          <ExternalLink href={entry.source} className="inline-flex min-h-6 items-center pointer-coarse:min-h-11">
                            {sourceHost(entry.source)}
                          </ExternalLink>
                        ) : null}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
