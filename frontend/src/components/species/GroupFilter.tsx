'use client';

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Check } from 'lucide-react';
import { SPECIES_GROUPS } from '@/lib/species';
import { cx } from '@/components/ui';

/**
 * Filtre par groupe d'une recherche en cours : une seule rangée, que l'on fait défiler sur un petit
 * écran. Le groupe actif y est toujours amené à la vue.
 */
export function GroupFilter({ selectedId, onSelect }: { selectedId: string | null; onSelect: (id: string | null) => void }) {
  const t = useTranslations('speciesSearch');
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = rail.current;
    const active = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && active) row.scrollLeft = active.offsetLeft - row.offsetLeft - 16;
  }, [selectedId]);
  return (
    <div ref={rail} role="group" aria-label={t('groupsLabel')} className="species-group-filter">
      {[null, ...SPECIES_GROUPS.map((group) => group.id)].map((id) => {
        const active = id === selectedId;
        return (
          <button
            key={id ?? 'all'}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(id)}
            className={cx(
              'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control border px-3.5 text-ui whitespace-nowrap transition-colors',
              active ? 'border-accent bg-accent-soft font-medium text-accent-text' : 'border-line-field bg-surface text-ink hover:bg-sunken',
            )}
          >
            {active ? <Check size={16} strokeWidth={2} aria-hidden="true" /> : null}
            {t(`groups.${id ?? 'all'}`)}
          </button>
        );
      })}
    </div>
  );
}

export default GroupFilter;
