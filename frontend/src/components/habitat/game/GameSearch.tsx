'use client';

import type { KeyboardEvent, SyntheticEvent } from 'react';
import { Lightbulb } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, cx } from '@/components/ui';
import { nextHint } from '@/lib/habitat/game/scenario';
import { isObserved } from '@/lib/habitat/game/state';
import type { Scenario, Topic } from '@/lib/habitat/game/types';
import { ActionBar } from './ActionBar';
import { useGameText } from './useGameText';

interface GameSearchProps {
  scenario: Scenario;
  picks: readonly Topic[];
  hints: readonly Topic[];
  /** La scène est affichée : ce qui se juge à l'œil n'est pas décrit d'office. */
  pictured: boolean;
  described: boolean;
  onDescribe: (described: boolean) => void;
  onToggle: (topic: Topic) => void;
  onHint: (event: SyntheticEvent) => void;
  onCheck: (event: SyntheticEvent) => void;
}

/** Entrée sur une case la coche, au lieu de valider la réponse encore incomplète. */
const onEnter = (toggle: () => void) => (event: KeyboardEvent) => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  if (!event.repeat) toggle();
};

/** Chercher : une ligne par élément, à cocher ici ou dans l'image. */
export function GameSearch({ scenario, picks, hints, pictured, described, onDescribe, onToggle, onHint, onCheck }: GameSearchProps) {
  const t = useTranslations('habitatGame');
  const text = useGameText();
  const { rows, found, right, faults, announced } = scenario;
  const observing = pictured && !described;
  // Un indice allume une ou deux lignes : les dernières ajoutées sont celles à comparer.
  const pair = hints.length ? rows.filter((topic) => hints.slice(hints.length % 2 === 0 ? -2 : -1).includes(topic)).map((topic) => rows.indexOf(topic) + 1) : [];
  const count = picks.length;
  const status = !count ? t('pickFirst') : announced && count > faults.length ? t('pickedMore', { count, total: faults.length }) : t('picked', { count });

  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        onCheck(event);
      }}
    >
      <fieldset className="m-0 min-w-0 border-0 p-0" aria-describedby="habitat-game-hint">
        <legend className="p-0 font-display text-h4 font-semibold text-ink">{t('question')}</legend>
        <p id="habitat-game-hint" className="m-0 mt-1 mb-3 text-ui text-ink-2">
          {t('hint')}
        </p>
        <ul className="m-0 grid list-none gap-2 p-0">
          {rows.map((topic, i) => {
            const checked = picks.includes(topic);
            const hidden = observing && isObserved(found, topic);
            return (
              <li key={topic}>
                <label
                  className={cx(
                    'flex min-h-13 cursor-pointer items-center gap-3 rounded-control border px-3 py-2 transition-colors',
                    'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-focus',
                    checked ? 'border-accent bg-accent-soft' : 'border-line-field bg-surface hover:border-accent hover:bg-sunken',
                  )}
                >
                  <span className={cx('w-4 shrink-0 text-center font-mono text-ui', checked ? 'text-accent-text' : 'text-ink-2')}>
                    {i + 1}
                  </span>
                  <span className="grid min-w-0 flex-1">
                    <span className="text-body font-medium text-ink">{t(`topics.${topic}`)}</span>
                    {hidden ? (
                      <span aria-hidden="true" className="text-ui text-ink-2">
                        {t('observe')}
                      </span>
                    ) : null}
                    <span className={hidden ? 'sr-only' : 'text-ui text-ink-2'}>{text.value(found, topic)}</span>
                    {hints.includes(topic) ? <span className="mt-1 text-ui font-medium text-accent-text">{t('hintNeed', { value: text.expected(right, topic) })}</span> : null}
                  </span>
                  <input type="checkbox" className="habitat-game-anchor size-5 shrink-0 accent-accent" checked={checked} onKeyDown={onEnter(() => onToggle(topic))} onChange={() => onToggle(topic)} />
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>
      {pictured ? (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-ui text-ink">
          <input type="checkbox" className="habitat-game-anchor size-5 shrink-0 accent-accent" checked={described} onKeyDown={onEnter(() => onDescribe(!described))} onChange={(event) => onDescribe(event.target.checked)} />
          {t('describe')}
        </label>
      ) : null}
      <ActionBar
        note={
          <p role="status" className="m-0 text-ui text-ink-2">
            {pair.length === 2 ? <span className="font-medium text-ink">{t('hintPair', { a: pair[0], b: pair[1] })} </span> : pair.length ? <span className="font-medium text-ink">{t('hintOne', { a: pair[0] })} </span> : null}
            {status}
          </p>
        }
      >
        <Button type="submit" size="lg" disabled={count === 0} className="flex-1 lg:flex-none">
          {t('check')}
        </Button>
        <Button size="lg" variant="secondary" iconStart={<Lightbulb size={18} aria-hidden="true" />} disabled={nextHint(scenario, picks, hints).length === 0} onClick={onHint}>
          {t('hintAction')}
        </Button>
      </ActionBar>
    </form>
  );
}
