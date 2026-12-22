'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { api } from '@/lib/api';
import { normalizeSpeciesResult, type SpeciesGroup, type SpeciesSummary } from '@/lib/species';
import { Alert, Button } from '@/components/ui';
import { SpeciesCard } from './SpeciesCard';

const PAGE_SIZE = 24;

type State = { status: 'idle' | 'loading' | 'failed' } | { status: 'done'; items: SpeciesSummary[] };

/**
 * Recherche dans GBIF, à la demande et jamais mêlée au catalogue : ces espèces n'ont ni conseils ni
 * alimentation vérifiés chez nous. À monter avec une `key` par recherche.
 */
export function GbifResults({ query, group }: { query: string; group: SpeciesGroup | null }) {
  const t = useTranslations('speciesSearch');
  const tCommon = useTranslations('common');
  const [state, setState] = useState<State>({ status: 'idle' });

  const search = async () => {
    setState({ status: 'loading' });
    try {
      const data = await api.searchSpecies(query, PAGE_SIZE, 0, { source: 'gbif', ...(group ? { class: group.gbifClass } : {}) });
      const items = (data.results ?? []).map(normalizeSpeciesResult).filter((s): s is SpeciesSummary => s !== null);
      // Une liste vide pendant une panne de GBIF ne prouve pas que l'espèce n'existe pas.
      setState(data.degraded && items.length === 0 ? { status: 'failed' } : { status: 'done', items });
    } catch {
      setState({ status: 'failed' });
    }
  };

  return (
    <section aria-labelledby="gbif-results-title" className="grid gap-3 border-t border-line pt-5">
      <h3 id="gbif-results-title" className="m-0 text-h4">
        {t('gbif.title')}
      </h3>
      <p className="m-0 max-w-prose text-ui text-ink-2">{t('gbif.note')}</p>
      {state.status === 'done' ? (
        state.items.length > 0 ? (
          <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {state.items.map((species) => (
              <SpeciesCard key={species.id} species={species} />
            ))}
          </ul>
        ) : (
          <p role="status" className="m-0 text-ui text-ink">
            {t('gbif.empty')}
          </p>
        )
      ) : state.status === 'failed' ? (
        <Alert
          severity="warning"
          title={t('gbif.failed')}
          action={
            <Button variant="secondary" size="sm" onClick={search}>
              {tCommon('retry')}
            </Button>
          }
        />
      ) : (
        <Button variant="secondary" wrap className="justify-self-start" loading={state.status === 'loading'} onClick={search}>
          {t('gbif.action')}
        </Button>
      )}
    </section>
  );
}

export default GbifResults;
