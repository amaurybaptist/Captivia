'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Share2 } from 'lucide-react';
import { Button } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { copyText } from '@/lib/clipboard';
import { tallyOf, type GameRound } from '@/lib/habitat/game/round';
import { judge } from '@/lib/habitat/game/scenario';
import type { Scenario } from '@/lib/habitat/game/types';
import { webPageUrl } from '@/lib/site-url';
import { studioHref } from './links';
import { useGameText } from './useGameText';

interface GameSummaryProps {
  round: GameRound;
  scenarios: Scenario[];
  onNewRound: () => void;
  /** Partie libre laissée en cours pendant l'habitat du jour. */
  onResumeFree: (() => void) | null;
  onLeave: () => void;
}

/** Fin de partie : ce qui a été vu, ce qu'il reste à retenir, et un résultat à partager sans rien dévoiler. */
export function GameSummary({ round, scenarios, onNewRound, onResumeFree, onLeave }: GameSummaryProps) {
  const t = useTranslations('habitatGame');
  const locale = useLocale();
  const text = useGameText();
  const heading = useRef<HTMLHeadingElement>(null);
  const [notice, setNotice] = useState('');
  const { found, total, wrong } = tallyOf(scenarios, round.answers);
  const daily = round.kind === 'daily';

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'center' });
  }, []);

  const share = async () => {
    // Ni l'espèce ni les erreurs : la personne qui reçoit le résultat peut encore jouer.
    const result = daily ? t('share.daily', { date: text.day(round.seed), found, total }) : t('share.free', { found, total });
    const message = [t('title'), result].join('\n');
    const url = webPageUrl(locale, '/jeu/habitat');
    setNotice('');
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text: message, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await copyText(`${message}\n${url}`);
      setNotice(t('share.copied'));
    } catch {
      setNotice(t('share.failed'));
    }
  };

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-10">
      <section aria-labelledby="habitat-game-result" className="grid gap-4">
        <div className="grid gap-1">
          {daily ? <p className="m-0 text-ui font-medium text-ink-2">{t('daily.label', { date: text.day(round.seed) })}</p> : null}
          <h2 id="habitat-game-result" ref={heading} tabIndex={-1} className="m-0 scroll-mt-24 font-display text-h2 font-semibold text-ink outline-none">
            {t('summary.title', { found, total })}
          </h2>
          <p className="m-0 text-body text-ink-2">{[t('summary.wrong', { count: wrong }), round.hinted ? t('summary.hints', { count: round.hinted }) : null].filter(Boolean).join(' ')}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          {onResumeFree ? <Button onClick={onResumeFree}>{t('summary.resumeFree')}</Button> : <Button onClick={onNewRound}>{t(daily ? 'summary.tryFree' : 'summary.again')}</Button>}
          <Button variant="secondary" iconStart={<Share2 size={18} aria-hidden="true" />} onClick={() => void share()}>
            {t('share.action')}
          </Button>
          <Button variant="quiet" onClick={onLeave}>
            {t('summary.back')}
          </Button>
        </div>
        <p role="status" className="m-0 min-h-5 text-ui text-ink-2">
          {notice}
        </p>
      </section>

      <section aria-labelledby="habitat-game-seen">
        <h2 id="habitat-game-seen" className="m-0 font-display text-h3 font-semibold text-ink">
          {t('summary.habitats', { count: scenarios.length })}
        </h2>
        <ol className="m-0 mt-3 list-none divide-y divide-line border-y border-line p-0">
          {scenarios.map((scenario, i) => {
            const { found: seen, missed } = judge(scenario, round.answers[i]);
            return (
              <li key={scenario.speciesId} className="grid gap-1 py-4">
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="m-0 text-body font-semibold text-ink">{text.name(scenario.speciesId)}</h3>
                  <p className="m-0 shrink-0 font-mono text-ui text-ink">{t('summary.score', { found: seen.length, total: scenario.faults.length })}</p>
                </div>
                <p className="m-0 text-body text-ink-2">{missed.length ? t('summary.missed', { list: text.list(missed.map((topic) => t(`topics.${topic}`))) }) : t('summary.allFound')}</p>
                <p className="m-0 text-ui">
                  <Link href={studioHref(scenario)} className="inline-flex min-h-8 items-center pointer-coarse:min-h-11">
                    {t('openStudio')}
                  </Link>
                </p>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
