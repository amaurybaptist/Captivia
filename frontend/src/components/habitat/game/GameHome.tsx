'use client';

import { useId, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button, Card, cx } from '@/components/ui';
import { indexOf, scenariosOf, tallyOf } from '@/lib/habitat/game/round';
import { dailyScenario } from '@/lib/habitat/game/scenario';
import { sceneOf, speciesOf } from '@/lib/habitat/game/state';
import { readRound } from '@/lib/habitat/game/storage';
import { placeOfHabitat } from '@/lib/place';
import { SCOPES, type Scope } from '@/lib/habitat/game/types';
import { StudioPlan } from '../studio/StudioPlan';
import { formatDimensions } from '../studio/format';
import { useGameText } from './useGameText';

interface GameHomeProps {
  owner: string;
  today: string;
  onDaily: () => void;
  onStart: (scope: Scope) => void;
  onResume: () => void;
}

function DailyCard({ owner, today, onDaily }: Pick<GameHomeProps, 'owner' | 'today' | 'onDaily'>) {
  const t = useTranslations('habitatGame');
  const studio = useTranslations('habitatStudio');
  const locale = useLocale();
  const text = useGameText();
  const [saved] = useState(() => readRound('daily', owner, today));
  const [scenario] = useState(() => dailyScenario(today));
  const { dimensions, items } = sceneOf(scenario.found);
  const name = text.name(scenario.speciesId);
  const tally = saved?.answers.length ? tallyOf([scenario], saved.answers) : null;
  const measures = { width: text.centimetres(dimensions.width), depth: text.centimetres(dimensions.depth) };
  return (
    <Card as="section" place={placeOfHabitat(speciesOf(scenario.speciesId))} title={t('daily.title')} titleId="habitat-game-daily">
      <div className="grid gap-5">
        <div className="mx-auto w-full max-w-md">
          <StudioPlan legible dimensions={dimensions} items={items} markers={[]} measures={measures} title={studio('plan.title', { species: name, size: formatDimensions(locale, dimensions) })} />
        </div>
        <div className="grid gap-1">
          <p className="m-0 font-display text-h4 font-semibold text-ink">{name}</p>
          <p className="m-0 text-ui text-ink-2">{tally ? `${t('summary.title', { found: tally.found, total: tally.total })}.` : t('daily.text')}</p>
        </div>
        <Button onClick={onDaily} variant={saved?.phase === 'finished' ? 'secondary' : 'primary'} className="w-full sm:w-auto sm:justify-self-start">
          {t(saved === null ? 'daily.start' : saved.phase === 'finished' ? 'daily.review' : 'daily.resume')}
        </Button>
      </div>
    </Card>
  );
}

function FreeCard({ owner, today, onStart, onResume }: Omit<GameHomeProps, 'onDaily'>) {
  const t = useTranslations('habitatGame');
  const name = useId();
  const [saved] = useState(() => {
    const round = readRound('free', owner, today);
    return round && round.phase !== 'finished' ? round : null;
  });
  const [scope, setScope] = useState<Scope>(saved?.scope ?? 'all');
  return (
    <Card as="section" title={t('free.title')} titleId="habitat-game-free">
      <form
        className="grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          onStart(scope);
        }}
      >
        {saved ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-5">
            <p className="m-0 min-w-0 text-body text-ink">
              <span className="font-medium">{t('free.saved')}</span>
              <br />
              <span className="text-ui text-ink-2">{[t(`scopes.${saved.scope}`), t('progress', { position: indexOf(saved) + 1, total: scenariosOf(saved).length })].join(' · ')}</span>
            </p>
            <Button onClick={onResume}>{t('free.resume')}</Button>
          </div>
        ) : null}
        <p className="m-0 max-w-prose text-body text-ink">{t('free.text')}</p>
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="mb-1.5 p-0 text-ui font-medium text-ink">{t('free.scope')}</legend>
          <div className="flex gap-1 rounded-control border border-line-field bg-surface p-1">
            {SCOPES.map((value) => (
              <label
                key={value}
                className={cx(
                  'flex min-h-11 flex-auto cursor-pointer items-center justify-center rounded-[4px] px-1.5 text-center text-ui font-medium transition-colors',
                  'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-focus',
                  value === scope ? 'bg-accent text-on-accent' : 'text-ink hover:bg-sunken',
                )}
              >
                <input type="radio" name={name} className="sr-only" checked={value === scope} onChange={() => setScope(value)} />
                {t(`scopes.${value}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button type="submit" variant={saved ? 'secondary' : 'primary'} className="w-full sm:w-auto">
            {t('free.start')}
          </Button>
          {saved ? <p className="m-0 text-ui text-ink-2">{t('free.replaces')}</p> : null}
        </div>
      </form>
    </Card>
  );
}

/** Accueil du jeu : l'habitat du jour, une partie libre, et la règle en trois phrases. */
export function GameHome(props: GameHomeProps) {
  const t = useTranslations('habitatGame');
  return (
    <div className="grid gap-8">
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <DailyCard owner={props.owner} today={props.today} onDaily={props.onDaily} />
        <FreeCard owner={props.owner} today={props.today} onStart={props.onStart} onResume={props.onResume} />
      </div>
      <section aria-labelledby="habitat-game-how" className="grid gap-3">
        <h2 id="habitat-game-how" className="m-0 font-display text-h3 font-semibold text-ink">
          {t('how.title')}
        </h2>
        <ol className="m-0 grid list-none gap-3 p-0 sm:grid-cols-3 sm:gap-6">
          {(['look', 'pick', 'learn'] as const).map((step, i) => (
            <li key={step} className="flex gap-3 border-t border-line pt-3 text-body text-ink">
              <span aria-hidden="true" className="font-mono text-ui leading-6 text-ink-2">
                {i + 1}
              </span>
              {t(`how.${step}`)}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
