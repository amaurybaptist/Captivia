'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button, ExternalLink, cx } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { sourceName } from '@/lib/dangers/data';
import { gameCards, gameLevels, isGood, judge, type DeckRound, type GameCard, type GameLevel } from '@/lib/dangers/game';
import { dangersPath } from '@/lib/dangers/groups';
import { LevelMark } from '../LevelMark';
import type { DangerTexts } from '../texts';
import { useDangerWords } from '../useDangerWords';
import { useDeckWords } from './useDeckWords';

/** Course du pouce à partir de laquelle un balayage compte. */
const SWIPE = 72;

interface DeckPlayProps {
  round: DeckRound;
  texts: DangerTexts;
  /** « Rex » ou « le chien ». */
  who: string;
  onAnswer: (level: GameLevel) => void;
  onNext: () => void;
}

export function DeckPlay({ round, texts, who, onAnswer, onNext }: DeckPlayProps) {
  const t = useTranslations('dangerGame');
  const locale = useLocale();
  const { and } = useDangerWords();
  const words = useDeckWords(round.group, texts, locale);
  const cards = new Map(gameCards(round.group).map((card) => [card.item.id, card]));
  const levels = gameLevels([...cards.values()]);
  const position = round.feedback ? round.answers.length - 1 : round.answers.length;
  const card = cards.get(round.ids[position]) as GameCard;
  const answer = round.feedback ? round.answers[position] : null;
  const verdict = answer ? judge(card.level, answer) : null;

  const board = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const result = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(0);
  const start = useRef<{ x: number; id: number } | null>(null);

  useEffect(() => {
    (round.feedback ? result : title).current?.focus({ preventScroll: true });
    (round.feedback ? feedback : board).current?.scrollIntoView?.({ block: 'nearest' });
  }, [position, round.feedback]);

  const handleKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
    const choice = levels.findIndex((_, index) => event.key === String(index + 1) || event.code === `Digit${index + 1}`);
    if (!round.feedback && choice >= 0) {
      event.preventDefault();
      onAnswer(levels[choice]);
    } else if (round.feedback && event.key === 'Enter' && !(event.target as HTMLElement).closest('a, button')) {
      event.preventDefault();
      onNext();
    }
  };

  // Vers la gauche, le plus grave ; vers la droite, le moins grave. La réponse du milieu reste aux boutons.
  const levelAt = (distance: number) => (distance <= -SWIPE ? levels[0] : distance >= SWIPE ? levels[levels.length - 1] : null);
  const swiped = levelAt(drag);
  const release = (event: PointerEvent, cancelled = false) => {
    if (start.current?.id !== event.pointerId) return;
    const answered = cancelled ? null : levelAt(event.clientX - start.current.x);
    start.current = null;
    setDrag(0);
    if (answered) onAnswer(answered);
  };
  const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  return (
    <section ref={board} aria-labelledby="deck-card" tabIndex={-1} onKeyDown={handleKey} className="grid scroll-mt-28 gap-4 outline-none">
      <div className="grid gap-2">
        <p className="m-0 text-ui text-ink-2">
          <span className="font-medium text-ink">{t('progress', { position: position + 1, total: round.ids.length })}</span>
          {' · '}
          {t('playingFor', { who })}
        </p>
        <div aria-hidden="true" className="h-1 overflow-hidden rounded-full bg-sunken">
          <div className="h-full bg-accent transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${(round.answers.length / round.ids.length) * 100}%` }} />
        </div>
      </div>

      <div className="overflow-hidden">
        <div
          onPointerDown={(event) => {
            if (round.feedback || event.pointerType === 'mouse') return;
            start.current = { x: event.clientX, id: event.pointerId };
            event.currentTarget.setPointerCapture?.(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (start.current?.id === event.pointerId) setDrag(event.clientX - start.current.x);
          }}
          onPointerUp={(event) => release(event)}
          onPointerCancel={(event) => release(event, true)}
          style={drag && !still ? { transform: `translateX(${Math.max(-120, Math.min(120, drag))}px)` } : undefined}
          className={cx('grid justify-items-center gap-1 rounded-card border border-line-strong bg-surface px-4 text-center', !round.feedback && 'touch-pan-y select-none', round.feedback ? 'py-4' : 'min-h-40 content-center py-8')}
        >
          <p className="m-0 text-ui text-ink-2">{t(`kinds.${card.item.kinds[0]}`)}</p>
          <h2 id="deck-card" ref={title} tabIndex={-1} className="m-0 max-w-full font-display text-h2 font-semibold text-balance wrap-break-word hyphens-auto text-ink outline-none">
            {words.name(card)}
          </h2>
          {card.item.latin ? (
            <p className="latin m-0 text-ui text-ink-2">
              <i lang="la">{card.item.latin}</i>
            </p>
          ) : null}
        </div>
      </div>

      {round.feedback ? (
        <>
          <div ref={feedback} className={cx('grid scroll-mt-28 scroll-mb-40 gap-3 border-l-2 pl-4 lg:scroll-mb-24', isGood(verdict!) ? 'border-ok' : 'border-accent')}>
            <h3 ref={result} tabIndex={-1} className="m-0 font-display text-h4 font-semibold text-ink outline-none">
              {t(`verdict.${verdict!}`)}
            </h3>
            <p className="m-0 flex items-center gap-2 text-body font-semibold text-ink">
              <LevelMark level={card.level} />
              {t(`answers.${card.level}`, { animal: and([round.group]) })}
            </p>
            {answer !== card.level ? <p className="m-0 text-ui text-ink-2">{t('yourAnswer', { level: t(`levels.${answer!}`) })}</p> : null}
            <p className="m-0 max-w-prose text-body text-ink">{words.why(card)}</p>
            <p className="m-0 flex flex-wrap gap-x-5">
              <ExternalLink href={card.source} className="inline-flex min-h-11 items-center text-ui font-medium text-accent-text underline underline-offset-2">
                {t('source', { name: sourceName(card.source) })}
              </ExternalLink>
              <Link href={dangersPath(round.group, card.item.id)} className="inline-flex min-h-11 items-center text-ui font-medium text-accent-text underline underline-offset-2">
                {t('sheet')}
              </Link>
            </p>
          </div>
          <div className="noprint fixed inset-x-0 bottom-[calc(var(--tabbar-h,60px)+env(safe-area-inset-bottom,0px))] z-20 border-t border-line-strong bg-paper px-[max(var(--gutter,16px),env(safe-area-inset-left,0px))] py-2 lg:static lg:border-0 lg:p-0">
            <Button size="lg" onClick={onNext} className="w-full lg:w-auto">
              {round.answers.length === round.ids.length ? t('seeSummary') : t('next')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <div role="group" aria-label={t('question', { who })} className="grid gap-2">
            <p aria-hidden="true" className="m-0 text-body font-medium text-ink">
              {t('question', { who })}
            </p>
            <div className={cx('grid gap-2', levels.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
              {levels.map((level, index) => (
                <button
                  key={level}
                  type="button"
                  aria-keyshortcuts={String(index + 1)}
                  onClick={() => onAnswer(level)}
                  className={cx(
                    'flex min-h-13 items-center gap-3 rounded-control border px-3 py-2.5 text-left text-body font-medium text-ink transition-colors hover:border-accent hover:bg-sunken',
                    swiped === level ? 'border-accent bg-accent-soft' : 'border-line-field bg-surface',
                  )}
                >
                  <LevelMark level={level} />
                  <span className="min-w-0 wrap-break-word hyphens-auto">{t(`levels.${level}`)}</span>
                </button>
              ))}
            </div>
          </div>
          <p className="m-0 text-ui text-ink-2 pointer-fine:hidden">{t('swipeHint', { left: t(`levels.${levels[0]}`), right: t(`levels.${levels[levels.length - 1]}`) })}</p>
          <p className="m-0 text-ui text-ink-2 pointer-coarse:hidden">{t(levels.length === 3 ? 'keyboard3' : 'keyboard2')}</p>
        </>
      )}
    </section>
  );
}
