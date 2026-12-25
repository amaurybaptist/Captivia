'use client';

import { useEffect, useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { X } from 'lucide-react';
import { Button, Field } from '@/components/ui';
import { COMMUNITY_LIMITS, communityApi, type CommunityTopic, type TopicItem } from '@/lib/community';
import { useCommunity } from './CommunityGate';
import { TopicName, useTopicLabel } from './People';
import { normalizeSearch } from './filters';

const DEBOUNCE_MS = 300;

/** Choix facultatif de l'espèce dont parle une publication : quelques lettres, puis un bouton par proposition. */
export default function TopicField({ value, onChange, disabled = false }: { value: CommunityTopic | null; onChange: (topic: CommunityTopic | null) => void; disabled?: boolean }) {
  const t = useTranslations('community');
  const labelOf = useTopicLabel();
  const { token } = useCommunity();
  const id = useId();
  const [text, setText] = useState('');
  const [found, setFound] = useState<{ q: string; items: TopicItem[]; failed: boolean } | null>(null);
  const q = normalizeSearch(text);

  useEffect(() => {
    if (!q) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      communityApi
        .topics(token, q)
        .then(({ items }) => !cancelled && setFound({ q, items, failed: false }))
        .catch(() => !cancelled && setFound({ q, items: [], failed: true }));
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q, token]);

  if (value) {
    return (
      <div className="grid content-start gap-1.5">
        <p className="m-0 text-ui font-medium text-ink">{t('compose.topicLabel')}</p>
        <div className="flex min-h-11 items-center justify-between gap-3 rounded-control border border-line-field bg-surface py-1 pr-1 pl-3">
          <span className="min-w-0 text-ui text-ink [overflow-wrap:anywhere]">
            <TopicName topic={value} />
          </span>
          <Button variant="quiet" size="sm" className="px-2" disabled={disabled} aria-label={t('compose.topicRemove', { name: labelOf(value) })} onClick={() => onChange(null)}>
            <X size={18} aria-hidden="true" />
          </Button>
        </div>
      </div>
    );
  }

  const current = q && found?.q === q ? found : null;
  return (
    <div className="grid content-start gap-2">
      <Field label={t('compose.topicLabel')} hint={t('compose.topicHint')}>
        <input
          type="search"
          value={text}
          maxLength={COMMUNITY_LIMITS.searchMax}
          autoComplete="off"
          disabled={disabled}
          placeholder={t('compose.topicPlaceholder')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Entrée choisit la première proposition ; elle n'envoie pas la publication.
            if (e.key !== 'Enter') return;
            e.preventDefault();
            if (current?.items[0]) onChange(current.items[0]);
          }}
        />
      </Field>
      <p id={`${id}-status`} role="status" className={current && current.items.length === 0 ? 'm-0 text-meta text-ink-2' : 'sr-only'}>
        {!current ? '' : current.failed ? t('errors.network.title') : current.items.length === 0 ? t('people.noTopic') : t('list.shown', { count: current.items.length })}
      </p>
      {current && current.items.length > 0 ? (
        <ul className="m-0 grid max-h-64 list-none divide-y divide-line overflow-y-auto rounded-control border border-line bg-surface p-0" aria-label={t('compose.topicResults')}>
          {current.items.map((topic) => (
            <li key={topic.speciesId}>
              <button type="button" onClick={() => onChange(topic)} className="block min-h-11 w-full px-3 py-2 text-left text-ui text-ink transition-colors hover:bg-sunken">
                <TopicName topic={topic} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
