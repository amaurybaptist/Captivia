'use client';

import { useCallback, useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Check, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, Figure, cx } from '@/components/ui';
import type { Difficulty, Game, QuizQuestion } from '@/lib/quiz/types';
import AnimalLinks from './AnimalLinks';
import CompanionLink from './CompanionLink';
import { photoOf, silhouetteOf } from './photo';

interface QuestionBoardProps {
  game: Game;
  difficulty: Difficulty;
  question: QuizQuestion;
  /** Position dans la partie, à partir de 1. */
  position: number;
  /** Nombre de questions ; absent au chronomètre, où l'on répond au plus de questions possible. */
  total?: number;
  score: number;
  /** Rang choisi ; null tant que la question est ouverte. */
  selected: number | null;
  /** Réponse envoyée, correction attendue. */
  pending?: boolean;
  last: boolean;
  onAnswer: (selected: number) => void;
  onNext: () => void;
  timer?: ReactNode;
  /** Remplace la question (chronomètre à l'arrêt) ; son titre porte `id="quiz-question"`. */
  children?: ReactNode;
}

/**
 * Une question, ses quatre réponses, puis la correction. Utilisable au pouce (la suite reste sous la
 * main, au-dessus de la barre d'onglets) et au clavier (1 à 4, puis Entrée) tant que le focus est ici.
 */
export default function QuestionBoard(props: QuestionBoardProps) {
  const { game, difficulty, question, position, total, score, selected, pending = false, last, onAnswer, onNext, timer, children } = props;
  const t = useTranslations('quiz');
  const verdict = useRef<HTMLHeadingElement>(null);
  const board = useRef<HTMLElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const corrected = selected !== null && question.answer !== null && !pending;
  const good = corrected && selected === question.answer;

  const covered = Boolean(children);

  // Le lecteur d'écran et le clavier suivent la partie : la pause, la question, puis sa correction.
  // Un bouton désactivé ou retiré perd le focus : il revient au titre à chaque changement d'état.
  useEffect(() => {
    if (pending) return;
    (corrected ? verdict.current : board.current?.querySelector<HTMLElement>('#quiz-question'))?.focus({ preventScroll: true });
    // « nearest » : rien ne bouge si tout est déjà visible ; la marge réserve la place de la barre du bas.
    (corrected ? feedback : board).current?.scrollIntoView?.({ block: 'nearest' });
  }, [question.id, corrected, covered, pending]);

  const handleKey = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      // La touche physique compte aussi : sur un clavier français, « 1 » demande la majuscule.
      const choice = ['1', '2', '3', '4'].findIndex((digit) => event.key === digit || event.code === `Digit${digit}`);
      if (selected === null && choice >= 0) {
        event.preventDefault();
        onAnswer(choice);
      } else if (corrected && event.key === 'Enter' && !(event.target as HTMLElement).closest('a, button')) {
        event.preventDefault();
        onNext();
      }
    },
    [corrected, onAnswer, onNext, selected],
  );

  const photoRound = game === 'photos';
  const photoCredit = question.animal.image;
  const companion = photoRound ? undefined : question.companion;
  // Sans photo, une question « Comprendre son animal » garde toute la largeur.
  const sidePhoto = !photoRound && (!companion || photoCredit !== null);
  return (
    <section ref={board} aria-labelledby="quiz-question" onKeyDown={handleKey} className="grid scroll-mt-28 gap-5">
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-ui text-ink-2">
          <p className="m-0">
            <span className="font-medium text-ink">{total ? t('progress', { position, total }) : t('progressOpen', { position })}</span>
            {' · '}
            {photoRound ? t(`levels.${difficulty}`) : `${t(`themes.${question.theme}`)}, ${t(`levels.${difficulty}`).toLocaleLowerCase()}`}
          </p>
          <div className="ml-auto flex items-center gap-4">
            {timer}
            <p className="m-0 font-mono text-ink">{t('score', { score })}</p>
          </div>
        </div>
        {total ? (
          <div aria-hidden="true" className="h-1 overflow-hidden rounded-full bg-sunken">
            <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${((corrected ? position : position - 1) / total) * 100}%` }} />
          </div>
        ) : null}
      </div>

      {children ?? (
        <>
          {photoRound ? (
            <div className="grid gap-2 md:max-w-lg">
              <Figure
                key={question.id}
                {...photoOf(question.animal, corrected ? question.animal.name : t('photoAlt'))}
                ratio="4/3"
                fallbackKind={silhouetteOf(question)}
                sizes="(min-width: 768px) 32rem, 100vw"
                creditPlacement={corrected ? 'caption' : 'external'}
                priority
              />
              {photoCredit && !corrected ? (
                // L'adresse de la page source nomme l'animal : le lien vient avec la correction.
                <p className="m-0 font-mono text-meta text-ink-2">
                  © {photoCredit.creator} · {photoCredit.licenseName}
                </p>
              ) : null}
            </div>
          ) : null}
          <h2 id="quiz-question" tabIndex={-1} className={cx('m-0 font-display font-semibold text-balance text-ink outline-none', photoRound ? 'text-h4' : 'text-h3')}>
            {question.prompt}
          </h2>
          <ol className={cx('m-0 grid list-none gap-2 p-0', photoRound ? 'grid-cols-2' : 'sm:grid-cols-2')}>
            {question.options.map((option, index) => {
              const isAnswer = corrected && index === question.answer;
              const isWrongChoice = corrected && !good && index === selected;
              return (
                <li key={option} className="grid">
                  <button
                    type="button"
                    disabled={selected !== null}
                    aria-keyshortcuts={String(index + 1)}
                    onClick={() => onAnswer(index)}
                    className={cx(
                      'flex min-h-13 items-center gap-3 rounded-control border px-3 py-2.5 text-left text-body transition-colors',
                      isAnswer
                        ? 'border-ok bg-ok-soft text-ink'
                        : isWrongChoice
                          ? 'border-danger bg-danger-soft text-ink'
                          : index === selected
                            ? 'border-accent bg-accent-soft text-ink'
                            : cx('border-line-field bg-surface', selected === null ? 'text-ink hover:border-accent hover:bg-sunken' : 'text-ink-2'),
                    )}
                  >
                    <span aria-hidden="true" className={cx('grid size-6 shrink-0 place-items-center font-mono text-ui', isAnswer ? 'text-ok' : isWrongChoice ? 'text-danger' : 'text-ink-2')}>
                      {isAnswer ? <Check size={20} strokeWidth={2.25} /> : isWrongChoice ? <X size={20} strokeWidth={2.25} /> : index + 1}
                    </span>
                    <span className="min-w-0 wrap-break-word hyphens-auto">
                      {option}
                      {isAnswer ? <span className="sr-only"> ({t('rightAnswer')})</span> : null}
                      {isWrongChoice ? <span className="sr-only"> ({t('yourAnswer')})</span> : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>

          {pending ? (
            <p role="status" className="m-0 text-ui text-ink-2">
              {t('checking')}
            </p>
          ) : null}

          {corrected ? (
            <div ref={feedback} className={cx('grid scroll-mt-28 scroll-mb-40 gap-4 border-l-2 pl-4 lg:scroll-mb-24', good ? 'border-ok' : 'border-danger', sidePhoto && 'sm:grid-cols-[minmax(0,1fr)_14rem]')}>
              <div className="min-w-0">
                <h3 ref={verdict} tabIndex={-1} className={cx('m-0 font-display text-h4 font-semibold outline-none', good ? 'text-ok' : 'text-danger')}>
                  {good ? t('correct') : t('wrong', { answer: question.options[question.answer ?? 0] })}
                </h3>
                <p className="m-0 mt-2 max-w-prose text-body text-ink">{question.explanation}</p>
                {companion ? (
                  <>
                    <p className="m-0 mt-3 max-w-prose border-t border-line pt-3 text-body text-ink">
                      <span className="font-medium">{t('companion.didYouKnow')} </span>
                      {companion.didYouKnow}
                    </p>
                    <p className="m-0 mt-2 flex flex-wrap items-center gap-x-4 text-ui text-ink-2">
                      <span>{question.animal.name}</span>
                      {companion.href ? <CompanionLink href={companion.href} /> : null}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="m-0 mt-3 text-ui text-ink-2">
                      {question.animal.name} · <i lang="la">{question.animal.taxon}</i>
                    </p>
                    <AnimalLinks animal={question.animal} />
                  </>
                )}
              </div>
              {sidePhoto ? (
                <Figure {...photoOf(question.animal, companion?.caption ?? question.animal.name)} ratio="4/3" fallbackKind={silhouetteOf(question)} caption={companion?.caption ?? undefined} sizes="(min-width: 640px) 14rem, 100vw" />
              ) : null}
            </div>
          ) : null}

          {corrected ? (
            <>
              <div aria-hidden="true" className="h-14 lg:hidden" />
              <div className="noprint fixed inset-x-0 bottom-[calc(var(--tabbar-h,60px)+env(safe-area-inset-bottom,0px))] z-20 border-t border-line-strong bg-paper px-[max(var(--gutter,16px),env(safe-area-inset-left,0px))] py-2 lg:static lg:border-0 lg:p-0">
                <Button size="lg" onClick={onNext} className="w-full lg:w-auto">
                  {last ? t('seeResults') : t('next')}
                </Button>
              </div>
            </>
          ) : null}
          {corrected || selected === null ? <p className="m-0 text-ui text-ink-2 pointer-coarse:hidden">{t(corrected ? 'keyboardNext' : 'keyboardAnswer')}</p> : null}
        </>
      )}
    </section>
  );
}
