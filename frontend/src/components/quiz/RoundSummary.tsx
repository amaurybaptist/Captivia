'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Figure, cx } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { speciesPath } from '@/lib/platform';
import type { AnsweredQuestion } from '@/lib/quiz/types';
import AnimalLinks from './AnimalLinks';
import CompanionLink from './CompanionLink';
import { photoOf } from './photo';

interface RoundSummaryProps {
  answers: AnsweredQuestion[];
  /** Jeu photo : la question est la même partout, c'est l'animal qui identifie l'erreur. */
  photos?: boolean;
  /** Ce qui a mis fin à la partie (« Temps écoulé »). */
  lead?: string;
  /** Record ou rang. */
  note?: ReactNode;
  /** Actions de fin de partie. */
  children: ReactNode;
}

/** Fin de partie : le score, ce qu'il reste à apprendre et les fiches à relire. */
export default function RoundSummary({ answers, photos = false, lead, note, children }: RoundSummaryProps) {
  const t = useTranslations('quiz');
  const heading = useRef<HTMLHeadingElement>(null);
  const missed = answers.filter(({ correct }) => !correct);
  // Les animaux manqués d'abord : ce sont les fiches les plus utiles.
  const sheets = [...missed, ...answers.filter(({ correct }) => correct)]
    .map(({ question }) => question.animal)
    .filter((animal, index, all) => animal.sheetId !== null && all.findIndex(({ taxon }) => taxon === animal.taxon) === index);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'center' });
  }, []);

  return (
    <div className="grid gap-10">
      <section aria-labelledby="quiz-result" className="grid gap-4">
        <div className="grid gap-1">
          {lead ? <p className="m-0 text-ui font-medium text-ink-2">{lead}</p> : null}
          <h2 id="quiz-result" ref={heading} tabIndex={-1} className="m-0 scroll-mt-24 font-display text-h2 font-semibold text-ink outline-none">
            {t('result', { score: answers.length - missed.length, total: answers.length })}
          </h2>
          {note ? <p className="m-0 text-body text-ink-2">{note}</p> : null}
        </div>
        <div className="flex flex-wrap gap-3">{children}</div>
      </section>

      {missed.length ? (
        <section aria-labelledby="quiz-missed">
          <h2 id="quiz-missed" className="m-0 font-display text-h3 font-semibold text-ink">
            {t('missedTitle')}
          </h2>
          <ol className="m-0 mt-3 list-none divide-y divide-line border-y border-line p-0">
            {missed.map(({ question, selected }, index) => (
              <li key={`${question.id}-${index}`} className={cx('grid gap-x-5 gap-y-3 py-4', photos && 'sm:grid-cols-[10rem_minmax(0,1fr)]')}>
                {photos ? <Figure {...photoOf(question.animal, question.animal.name)} ratio="4/3" sizes="(min-width: 640px) 10rem, 100vw" /> : null}
                <div className="grid content-start gap-1.5">
                <h3 className="m-0 text-body font-semibold text-ink">{photos ? question.animal.name : question.prompt}</h3>
                <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-ui">
                  <dt className="text-ink-2">{t('rightAnswer')}</dt>
                  <dd className="m-0 font-medium text-ink">{question.options[question.answer]}</dd>
                  <dt className="text-ink-2">{t('yourAnswer')}</dt>
                  <dd className="m-0 text-ink">{question.options[selected]}</dd>
                </dl>
                <p className="m-0 max-w-prose text-body text-ink">{question.explanation}</p>
                {question.companion ? (
                  <>
                    <p className="m-0 max-w-prose text-ui text-ink-2">
                      <span className="font-medium">{t('companion.didYouKnow')} </span>
                      {question.companion.didYouKnow}
                    </p>
                    {question.companion.href ? (
                      <p className="m-0">
                        <CompanionLink href={question.companion.href} />
                      </p>
                    ) : null}
                  </>
                ) : (
                  <AnimalLinks animal={question.animal} />
                )}
                </div>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {sheets.length ? (
        <section aria-labelledby="quiz-sheets">
          <h2 id="quiz-sheets" className="m-0 font-display text-h3 font-semibold text-ink">
            {t('sheetsTitle')}
          </h2>
          <ul className="m-0 mt-3 grid list-none gap-x-6 border-t border-line p-0 sm:grid-cols-2">
            {sheets.map((animal) => (
              <li key={animal.taxon} className="border-b border-line">
                <Link href={speciesPath(animal.sheetId!)} className="flex min-h-12 flex-wrap items-baseline gap-x-2 py-3 text-body text-ink no-underline hover:text-accent-text">
                  <span className="font-medium underline underline-offset-2">{animal.name}</span>
                  <i lang="la" className="latin text-ui text-ink-2">
                    {animal.taxon}
                  </i>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
