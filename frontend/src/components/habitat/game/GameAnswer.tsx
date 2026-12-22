'use client';

import { type Ref } from 'react';
import { useTranslations } from 'next-intl';
import { Check } from 'lucide-react';
import { Badge, ExternalLink, cx, type BadgeTone } from '@/components/ui';
import { judge } from '@/lib/habitat/game/scenario';
import type { Scenario, Topic } from '@/lib/habitat/game/types';
import { sourceHost } from '../studio/format';
import { useGameText } from './useGameText';

type Status = 'found' | 'missed' | 'wrong';
const TONES: Record<Status, BadgeTone> = { found: 'ok', missed: 'warn', wrong: 'neutral' };
const EDGE: Record<Status, string> = { found: 'border-ok', missed: 'border-warn', wrong: 'border-line-strong' };

export const findingId = (topic: Topic) => `constat-${topic}`;

/** La correction d'un habitat : chaque erreur, ce qu'il faut à la place, pourquoi, et d'où ça vient. */
export function GameAnswer({ scenario, picks, repaired, verdictRef }: { scenario: Scenario; picks: readonly Topic[]; repaired: boolean; verdictRef: Ref<HTMLHeadingElement> }) {
  const t = useTranslations('habitatGame');
  const studio = useTranslations('habitatStudio');
  const text = useGameText();
  const { found, missed, wrong } = judge(scenario, picks);
  const total = scenario.faults.length;
  const fine = scenario.rows.filter((topic) => !wrong.includes(topic) && !scenario.faults.some((fault) => fault.topic === topic));
  const number = (topic: Topic) => scenario.rows.indexOf(topic) + 1;

  const finding = (topic: Topic, status: Status) => {
    const fault = scenario.faults.find((entry) => entry.topic === topic);
    const here = text.value(scenario.found, topic);
    const wanted = text.expected(scenario.right, topic);
    return (
      <li key={topic} id={findingId(topic)} tabIndex={-1} className={cx('habitat-game-anchor grid gap-2 border-l-2 pl-4', EDGE[status])}>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h4 className="m-0 text-body font-semibold text-ink">
            <span className="mr-2 font-mono text-ui font-normal text-ink-2">{number(topic)}</span>
            {t(`topics.${topic}`)}
          </h4>
          <Badge tone={TONES[status]}>{t(`status.${status}`)}</Badge>
        </div>
        {fault ? <p className="m-0 text-body text-ink">{text.why(scenario.speciesId, fault.proof)}</p> : <p className="m-0 text-body text-ink">{t('fine')}</p>}
        <dl className="m-0 grid gap-x-3 gap-y-1 text-ui sm:grid-cols-[auto_minmax(0,1fr)]">
          <dt className="text-ink-2">{t('here')}</dt>
          <dd className="m-0 mb-1 text-ink sm:mb-0">{here}</dd>
          {here === wanted ? null : (
            <>
              <dt className="text-ink-2">{t('wanted')}</dt>
              <dd className="m-0 font-medium text-ink">{wanted}</dd>
            </>
          )}
        </dl>
        {fault ? (
          <p className="m-0 text-meta">
            <ExternalLink href={fault.proof.source} className="inline-flex min-h-6 items-center pointer-coarse:min-h-11">
              {studio('source', { host: sourceHost(fault.proof.source) })}
            </ExternalLink>
          </p>
        ) : null}
      </li>
    );
  };

  return (
    <div className="grid gap-5">
      <div className="grid gap-1">
        <h3 ref={verdictRef} tabIndex={-1} className="habitat-game-anchor m-0 font-display text-h4 font-semibold text-ink outline-none">
          {t(`verdict.${missed.length === 0 ? 'all' : found.length ? 'some' : 'none'}`, { found: found.length, total })}
        </h3>
        <p role="status" className="m-0 flex items-center gap-1.5 text-ui font-medium text-ok">
          {repaired ? (
            <>
              <Check size={16} aria-hidden="true" />
              {t('repaired')}
            </>
          ) : null}
        </p>
      </div>
      <ol className="m-0 grid list-none gap-6 p-0">
        {scenario.faults.map(({ topic }) => finding(topic, found.includes(topic) ? 'found' : 'missed'))}
        {wrong.map((topic) => finding(topic, 'wrong'))}
      </ol>
      {fine.length ? <p className="m-0 border-t border-line pt-4 text-ui text-ink-2">{t('restFine', { list: text.list(fine.map((topic) => t(`topics.${topic}`))) })}</p> : null}
    </div>
  );
}
