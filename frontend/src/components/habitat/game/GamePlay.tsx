'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Button, buttonClasses, cx } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { indexOf, reduceRound, scenariosOf, type GameRound, type RoundAction } from '@/lib/habitat/game/round';
import { MOST_FAULTS, judge } from '@/lib/habitat/game/scenario';
import { speciesOf } from '@/lib/habitat/game/state';
import type { Scenario, Topic } from '@/lib/habitat/game/types';
import { GameAnswer, findingId } from './GameAnswer';
import { GameStage, type StageMark } from './GameStage';
import { GameSummary } from './GameSummary';
import { studioHref } from './links';
import { useGameText } from './useGameText';

function marksOf(scenario: Scenario, round: GameRound, status: (key: 'found' | 'missed' | 'wrong') => string): StageMark[] {
  const number = (topic: Topic) => scenario.rows.indexOf(topic) + 1;
  if (round.phase === 'search') {
    return scenario.rows.map((topic) => ({ topic, number: number(topic), state: round.picks.includes(topic) ? 'picked' : 'open' }));
  }
  // Une fois réparé, l'habitat n'a plus que des points réglés.
  if (round.phase === 'repaired') return scenario.faults.map(({ topic }) => ({ topic, number: number(topic), state: 'found' }));
  const { found, missed, wrong } = judge(scenario, round.answers[round.answers.length - 1] ?? []);
  return (['found', 'missed', 'wrong'] as const).flatMap((state) => ({ found, missed, wrong })[state].map((topic) => ({ topic, number: number(topic), state, status: status(state) })));
}

/** Barre d'action : sous le pouce au-dessus des onglets, dans la page sur un grand écran. */
function ActionBar({ children }: { children: ReactNode }) {
  return (
    <>
      <div aria-hidden="true" className="h-16 lg:hidden" />
      <div className="noprint fixed inset-x-0 bottom-[calc(var(--tabbar-h,60px)+env(safe-area-inset-bottom,0px))] z-20 border-t border-line-strong bg-paper px-[max(var(--gutter,16px),env(safe-area-inset-left,0px))] py-2 lg:static lg:border-0 lg:p-0">
        <div className="flex gap-2 lg:flex-wrap">{children}</div>
      </div>
    </>
  );
}

interface GamePlayProps {
  initial: GameRound;
  onChange: (round: GameRound) => void;
  onNewRound: () => void;
  onLeave: () => void;
}

export function GamePlay({ initial, onChange, onNewRound, onLeave }: GamePlayProps) {
  const t = useTranslations('habitatGame');
  const text = useGameText();
  const [round, setRound] = useState(initial);
  const scenarios = useMemo(() => scenariosOf({ kind: initial.kind, seed: initial.seed, scope: initial.scope }), [initial.kind, initial.scope, initial.seed]);
  const heading = useRef<HTMLHeadingElement>(null);
  const verdict = useRef<HTMLHeadingElement>(null);
  const hold = useRef<(() => Promise<void>) | null>(null);
  const keepHold = useCallback((next: (() => Promise<void>) | null) => {
    hold.current = next;
  }, []);
  const { phase, picks, answers } = round;
  const index = indexOf(round);
  const scenario = scenarios[index];

  // La capture avant réparation prend un instant : l'action part toujours de l'état le plus récent.
  const latest = useRef(initial);
  const act = useCallback(
    (action: RoundAction) => {
      const next = reduceRound(latest.current, action);
      if (next === latest.current) return;
      latest.current = next;
      setRound(next);
      onChange(next);
    },
    [onChange],
  );
  /** Garde l'image d'avant le temps du fondu, puis change la scène. */
  const change = async (action: RoundAction) => {
    await hold.current?.();
    act(action);
  };

  // Le clavier et le lecteur d'écran suivent la partie : l'habitat, puis sa correction.
  const searching = phase === 'search';
  const finished = phase === 'finished';
  useEffect(() => {
    if (finished) return;
    const target = searching ? heading.current : verdict.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: 'start' });
    // Réparer ou revoir l'habitat de départ ne déplace rien ; changer d'habitat, si.
  }, [index, searching, finished]);

  if (finished) return <GameSummary round={round} scenarios={scenarios} onNewRound={onNewRound} onLeave={onLeave} />;

  const species = speciesOf(scenario.speciesId);
  const adult = text.adult(species);
  const last = answers.length === scenarios.length;
  const touch = (topic: Topic) => {
    if (searching) {
      act({ type: 'toggle', topic });
      return;
    }
    const row = document.getElementById(findingId(topic));
    row?.focus({ preventScroll: true });
    row?.scrollIntoView?.({ block: 'start' });
  };
  const nextButton = (variant: 'primary' | 'secondary') => (
    <Button size="lg" variant={variant} wrap className="flex-1 lg:flex-none" onClick={() => act({ type: 'next', total: scenarios.length })}>
      {t(last ? 'finish' : 'next')}
    </Button>
  );

  return (
    <section aria-labelledby="habitat-game-species" className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
      <div className="grid gap-1">
        <div className="flex items-center justify-between gap-4">
          <p className="m-0 min-w-0 text-ui font-medium text-ink">
            {round.kind === 'daily' ? t('daily.label', { date: text.day(round.seed) }) : t('progress', { position: index + 1, total: scenarios.length })}
          </p>
          <Button variant="quiet" size="sm" className="-mr-3" onClick={onLeave}>
            {t('leave')}
          </Button>
        </div>
        {round.kind === 'free' ? (
          <div aria-hidden="true" className="h-1 overflow-hidden rounded-full bg-sunken">
            <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${(answers.length / scenarios.length) * 100}%` }} />
          </div>
        ) : null}
      </div>
      <div className="grid gap-1">
        <h2 id="habitat-game-species" ref={heading} tabIndex={-1} className="m-0 scroll-mt-10 font-display text-h3 font-semibold text-ink outline-none">
          {text.name(species.id)}
        </h2>
        <p className="m-0 text-ui text-ink-2">
          <i lang="la" className="latin">
            {species.scientificName}
          </i>
          {adult ? ` · ${t('adult', { size: adult })}` : null}
        </p>
        <p className="m-0 mt-1 text-body text-ink">{scenario.announced ? t('count', { count: scenario.faults.length }) : t('countHidden', { most: MOST_FAULTS })}</p>
      </div>

      <div className="habitat-studio-bench habitat-game-bench">
        <GameStage key={index} habitat={phase === 'repaired' ? scenario.right : scenario.found} marks={marksOf(scenario, round, (key) => t(`status.${key}`))} onTouch={touch} onReady={keepHold} />
        <div className="grid min-w-0 content-start gap-5">
          {searching ? (
            <form
              className="grid gap-5"
              onSubmit={(event) => {
                event.preventDefault();
                act({ type: 'check' });
              }}
            >
              <fieldset className="m-0 min-w-0 border-0 p-0" aria-describedby="habitat-game-hint">
                <legend className="p-0 font-display text-h4 font-semibold text-ink">{t('question')}</legend>
                <p id="habitat-game-hint" className="m-0 mt-1 mb-3 text-ui text-ink-2">
                  {t('hint')}
                </p>
                <ul className="m-0 grid list-none gap-2 p-0">
                  {scenario.rows.map((topic, i) => {
                    const checked = picks.includes(topic);
                    return (
                      <li key={topic}>
                        <label
                          className={cx(
                            'flex min-h-13 cursor-pointer items-center gap-3 rounded-control border px-3 py-2 transition-colors',
                            'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-focus',
                            checked ? 'border-accent bg-accent-soft' : 'border-line-field bg-surface hover:border-accent hover:bg-sunken',
                          )}
                        >
                          <span aria-hidden="true" className={cx('w-4 shrink-0 text-center font-mono text-ui', checked ? 'text-accent-text' : 'text-ink-2')}>
                            {i + 1}
                          </span>
                          <span className="grid min-w-0 flex-1">
                            <span className="text-body font-medium text-ink">{t(`topics.${topic}`)}</span>
                            <span className="text-ui text-ink-2">{text.value(scenario.found, topic)}</span>
                          </span>
                          <input type="checkbox" className="habitat-game-anchor size-5 shrink-0 accent-accent" checked={checked} onChange={() => act({ type: 'toggle', topic })} />
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
              <p role="status" className="m-0 text-ui text-ink-2">
                {picks.length ? t('picked', { count: picks.length }) : t('pickFirst')}
              </p>
              <ActionBar>
                <Button type="submit" size="lg" disabled={picks.length === 0} className="flex-1 lg:flex-none">
                  {t('check')}
                </Button>
              </ActionBar>
            </form>
          ) : (
            <>
              <GameAnswer scenario={scenario} picks={answers[index]} repaired={phase === 'repaired'} verdictRef={verdict} />
              <p className="m-0 text-ui">
                <Link href={studioHref(scenario)} className={buttonClasses({ variant: 'quiet', size: 'sm', wrap: true, className: '-ml-3' })}>
                  {t('openStudio')}
                </Link>
              </p>
              <ActionBar>
                {phase === 'answer' ? (
                  <>
                    <Button size="lg" wrap className="flex-1 lg:flex-none" onClick={() => void change({ type: 'repair' })}>
                      {t('repair')}
                    </Button>
                    {nextButton('secondary')}
                  </>
                ) : (
                  <>
                    <Button size="lg" variant="secondary" wrap className="flex-1 lg:flex-none" onClick={() => void change({ type: 'compare' })}>
                      {t('compare')}
                    </Button>
                    {nextButton('primary')}
                  </>
                )}
              </ActionBar>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
