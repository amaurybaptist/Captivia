'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Button, buttonClasses } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { indexOf, reduceRound, scenariosOf, type GameRound, type RoundAction } from '@/lib/habitat/game/round';
import { MOST_FAULTS, judge, repairedState } from '@/lib/habitat/game/scenario';
import { speciesOf } from '@/lib/habitat/game/state';
import type { Scenario, Topic } from '@/lib/habitat/game/types';
import { webglAvailable } from '../studio/SceneLoading';
import { useMotionAllowed } from '../studio/useMotionAllowed';
import { ActionBar } from './ActionBar';
import { GameAnswer, findingId } from './GameAnswer';
import { GameSearch } from './GameSearch';
import { GameStage, type StageMark } from './GameStage';
import { GameSummary } from './GameSummary';
import { studioHref } from './links';
import { useGameText } from './useGameText';

/** Temps laissé à chaque réparation : le fondu, puis de quoi voir ce qui a changé. */
const REPAIR_MS = 1500;
/** Les boutons se remplacent au même endroit : un double toucher ne doit pas déclencher l'action suivante. */
const SETTLE_MS = 450;

function marksOf(scenario: Scenario, round: GameRound, repaired: number, status: (key: 'found' | 'missed' | 'wrong') => string): StageMark[] {
  const number = (topic: Topic) => scenario.rows.indexOf(topic) + 1;
  if (round.phase === 'search') {
    return scenario.rows.map((topic) => ({ topic, number: number(topic), state: round.picks.includes(topic) ? 'picked' : 'open' }));
  }
  // Chaque erreur réparée passe au vert ; une fois tout réparé, il ne reste que des points réglés.
  if (round.phase === 'repaired') return scenario.faults.map(({ topic }, i) => ({ topic, number: number(topic), state: i < repaired ? 'found' : 'due' }));
  const { found, missed, wrong } = judge(scenario, round.answers[round.answers.length - 1] ?? []);
  return (['found', 'missed', 'wrong'] as const).flatMap((state) => ({ found, missed, wrong })[state].map((topic) => ({ topic, number: number(topic), state, status: status(state) })));
}

interface GamePlayProps {
  initial: GameRound;
  onChange: (round: GameRound) => void;
  onNewRound: () => void;
  onResumeFree: (() => void) | null;
  onLeave: () => void;
}

export function GamePlay({ initial, onChange, onNewRound, onResumeFree, onLeave }: GamePlayProps) {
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
  const motionAllowed = useMotionAllowed();
  const [supported, setSupported] = useState(webglAvailable);
  const [plan, setPlan] = useState(false);
  const [described, setDescribed] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  /** Nombre d'erreurs déjà réparées pendant la réparation ; `null` quand rien n'est en cours. */
  const [step, setStep] = useState<number | null>(null);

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
  const changedAt = useRef(-SETTLE_MS);
  useEffect(() => {
    changedAt.current = performance.now();
  }, [answers.length, phase]);
  // L'heure du geste, pas celle de son traitement : une scène qui se construit peut le retarder.
  const tooSoon = (event: { timeStamp: number }) => event.timeStamp - changedAt.current < SETTLE_MS;
  /** Si la scène a défilé hors de vue, elle revient : c'est elle qui change. */
  const showStage = () => {
    const box = stage.current?.querySelector('figure')?.getBoundingClientRect();
    if (box && box.bottom < box.height * 0.6) stage.current?.querySelector('figure')?.scrollIntoView?.({ block: 'start' });
  };
  /** Garde l'image d'avant le temps du fondu, puis change la scène. */
  const compare = async (event: { timeStamp: number }) => {
    if (tooSoon(event)) return;
    showStage();
    await hold.current?.();
    setStep(null);
    act({ type: 'compare' });
  };
  const repair = (event: { timeStamp: number }) => {
    if (tooSoon(event)) return;
    showStage();
    setStep(motionAllowed && supported && !plan ? 0 : null);
    act({ type: 'repair' });
  };
  const repaired = step ?? scenario.faults.length;
  const habitat = useMemo(() => (phase === 'repaired' ? repairedState(scenario, repaired) : scenario.found), [phase, repaired, scenario]);
  // Une erreur après l'autre, chacune en fondu ; passer à la suite ou revenir en arrière interrompt la réparation.
  const steps = scenario.faults.length;
  useEffect(() => {
    if (step === null || phase !== 'repaired') return;
    let current = true;
    const timer = setTimeout(
      async () => {
        await hold.current?.();
        if (current) setStep(step + 1 < steps ? step + 1 : null);
      },
      step === 0 ? 250 : REPAIR_MS,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [phase, step, steps]);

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

  if (finished) {
    // Le second toucher de « Voir le bilan » ne doit ni ouvrir l'atelier ni relancer une partie.
    const settle = (event: MouseEvent) => {
      if (!tooSoon(event)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    return (
      <div onClickCapture={settle}>
        <GameSummary round={round} scenarios={scenarios} onNewRound={onNewRound} onResumeFree={onResumeFree} onLeave={onLeave} />
      </div>
    );
  }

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
    <Button size="lg" variant={variant} wrap className="flex-1 lg:flex-none" onClick={(event) => {
        if (tooSoon(event)) return;
        setStep(null);
        act({ type: 'next', total: scenarios.length });
      }}>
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
        <h2 id="habitat-game-species" ref={heading} tabIndex={-1} aria-describedby="habitat-game-count" className="m-0 scroll-mt-10 font-display text-h3 font-semibold text-ink outline-none">
          {text.name(species.id)}
        </h2>
        <p className="m-0 text-ui text-ink-2">
          <i lang="la" className="latin">
            {species.scientificName}
          </i>
          {adult ? ` · ${t('adult', { size: adult })}` : null}
        </p>
        <p id="habitat-game-count" className="m-0 mt-1 text-body text-ink">{scenario.announced ? t('count', { count: scenario.faults.length }) : t('countHidden', { most: MOST_FAULTS })}</p>
      </div>

      <div className="habitat-studio-bench habitat-game-bench">
        <div ref={stage} className="contents">
          <GameStage
            key={index}
            supported={supported}
            plan={plan}
            onPlan={setPlan}
            onFailure={() => setSupported(false)}
            habitat={habitat}
            marks={marksOf(scenario, round, repaired, (key) => t(`status.${key}`))}
            onTouch={touch}
            onReady={keepHold}
          />
        </div>
        <div className="grid min-w-0 content-start gap-5">
          {searching ? (
            <GameSearch
              scenario={scenario}
              picks={picks}
              hints={round.hints}
              pictured={supported && !plan}
              described={described}
              onDescribe={setDescribed}
              onToggle={(topic) => act({ type: 'toggle', topic })}
              onHint={(event) => tooSoon(event) || act({ type: 'hint', scenario })}
              onCheck={(event) => tooSoon(event) || act({ type: 'check' })}
            />
          ) : (
            <>
              <GameAnswer scenario={scenario} picks={answers[index]} repair={phase !== 'repaired' ? null : { done: repaired, next: step === null ? null : scenario.faults[repaired].topic }} verdictRef={verdict} />
              <p className="m-0 text-ui">
                <Link href={studioHref(scenario)} className={buttonClasses({ variant: 'quiet', size: 'sm', wrap: true, className: '-ml-3' })}>
                  {t('openStudio')}
                </Link>
              </p>
              <ActionBar>
                {phase === 'answer' ? (
                  <>
                    <Button size="lg" wrap className="flex-1 lg:flex-none" onClick={repair}>
                      {t('repair')}
                    </Button>
                    {nextButton('secondary')}
                  </>
                ) : (
                  <>
                    <Button size="lg" variant="secondary" wrap className="flex-1 lg:flex-none" onClick={(event) => void compare(event)}>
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
