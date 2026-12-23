'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Share2 } from 'lucide-react';
import { Button } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { copyText } from '@/lib/clipboard';
import { speciesPath } from '@/lib/platform';
import type { QuizLocale } from '@/lib/quiz/types';
import { giveUp, guess, resultOf, revealNext, totalOf, type Round } from '@/lib/quiz/who-am-i/engine';
import type { WhoAmICopy } from '@/lib/quiz/who-am-i/i18n';
import { resultLine, shareText } from '@/lib/quiz/who-am-i/share';
import type { Riddle } from '@/lib/quiz/who-am-i/types';
import { webPageUrl } from '@/lib/site-url';
import AnimalCombobox from './AnimalCombobox';
import Clues, { RiddlePhoto } from './Clues';

const fill = (template: string, values: Record<string, string | number>) => template.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ''));

interface RiddleRoundProps {
  riddle: Riddle;
  riddles: readonly Riddle[];
  copy: WhoAmICopy;
  locale: QuizLocale;
  round: Round;
  /** Numéro de l'énigme du jour ; absent en partie libre. */
  number?: number;
  onChange: (round: Round) => void;
  /** Actions de fin de partie. */
  children: ReactNode;
}

export default function RiddleRound({ riddle, riddles, copy, locale, round, number, onChange, children }: RiddleRoundProps) {
  const t = useTranslations('whoAmI');
  const [input, setInput] = useState('');
  const [notice, setNotice] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const over = round.status !== 'playing';
  const total = totalOf(round);

  const act = (after: Round) => {
    onChange(after);
    // Au pouce, le clavier se referme pour laisser lire le nouvel indice.
    if (window.matchMedia?.('(pointer: coarse)').matches) {
      if (after.revealed !== round.revealed) field.current?.blur();
    } else if (after.status === 'playing' && after.revealed === totalOf(after)) {
      // Le bouton « indice suivant » disparaît : le clavier ne doit pas repartir du haut de la page.
      field.current?.focus();
    }
  };
  const submit = () => {
    const after = guess(round, input, riddle, riddles, locale);
    if (after === round) {
      // Un double appui renvoie un champ déjà vidé : le verdict affiché reste.
      if (input.trim() || !notice) setNotice(input.trim() ? t('already') : t('empty'));
      field.current?.focus();
      return;
    }
    const verdict = after.guesses.at(-1)!.verdict;
    setNotice(verdict === 'wrong' && after.status === 'lost' ? copy.verdict.lost : copy.verdict[verdict]);
    setInput('');
    act(after);
  };

  // Le nouvel indice reste en vue, sans déplacer le focus.
  useEffect(() => {
    if (!over && round.revealed > 1) status.current?.scrollIntoView?.({ block: 'nearest' });
  }, [over, round.revealed]);

  if (over) return <RiddleEnd riddle={riddle} copy={copy} round={round} number={number}>{children}</RiddleEnd>;

  return (
    <div className="grid gap-5">
      <p className="m-0 text-ui text-ink-2">
        <span className="font-medium text-ink">{number === undefined ? t('free.title') : t('number', { number })}</span>
        {' · '}
        {fill(copy.play.progress, { clues: round.revealed, total })}
      </p>
      <Clues riddle={riddle} copy={copy} count={round.revealed} />
      <p ref={status} role="status" className="m-0 scroll-mb-64 text-body font-medium text-ink empty:hidden">
        {notice}
      </p>
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <AnimalCombobox ref={field} label={copy.play.prompt} value={input} riddles={riddles} onChange={(value) => { setInput(value); setNotice(''); }} />
        <Button type="submit" className="w-full sm:w-auto sm:justify-self-start">
          {copy.play.guess}
        </Button>
      </form>
      <div className="flex flex-wrap gap-3">
        {round.revealed < total ? (
          <Button variant="secondary" onClick={(event) => {
            // Un double appui ne dévoile qu'un indice.
            if (event.detail > 1) return;
            setNotice('');
            act(revealNext(round));
          }}>
            {copy.play.next}
          </Button>
        ) : null}
        <Button variant="quiet" onClick={() => onChange(giveUp(round))}>
          {copy.play.giveUp}
        </Button>
      </div>
      {round.guesses.length ? (
        <p className="m-0 text-ui text-ink-2">{t('tried', { list: new Intl.ListFormat(locale, { type: 'conjunction' }).format(round.guesses.map(({ text }) => text)) })}</p>
      ) : null}
    </div>
  );
}

function RiddleEnd({ riddle, copy, round, number, children }: Pick<RiddleRoundProps, 'riddle' | 'copy' | 'round' | 'number' | 'children'>) {
  const t = useTranslations('whoAmI');
  const ui = useLocale();
  const heading = useRef<HTMLHeadingElement>(null);
  const [shared, setShared] = useState('');
  const result = resultOf(round)!;

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'center' });
  }, []);

  const share = async () => {
    const url = webPageUrl(ui, '/jeu/qui-suis-je');
    const text = shareText(result, copy, { number });
    setShared('');
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await copyText(`${text}\n${url}`);
      setShared(t('copied'));
    } catch {
      setShared(t('copyFailed'));
    }
  };

  return (
    <div className="grid gap-6">
      <section aria-labelledby="who-result" className="grid gap-4">
        <div className="grid gap-1">
          <p className="m-0 text-ui font-medium text-ink-2">{number === undefined ? t('free.title') : t('number', { number })}</p>
          <h2 id="who-result" ref={heading} tabIndex={-1} className="m-0 scroll-mt-24 font-display text-h2 font-semibold wrap-break-word hyphens-auto text-ink outline-none">
            {fill(copy.answer, { name: riddle.name })}
          </h2>
          <p className="latin m-0 text-ui text-ink-2">
            <i lang="la">{riddle.scientificName}</i>
          </p>
          <p className="m-0 mt-2 text-body text-ink">
            {copy.rank[result.rank]}
            {result.found ? ` ${resultLine(result, copy)}.` : ''}
          </p>
        </div>
        <RiddlePhoto riddle={riddle} revealed />
        <p className="m-0">
          <Link href={speciesPath(riddle.speciesId)} className="inline-flex min-h-11 items-center text-body font-medium text-accent-text underline underline-offset-2">
            {t('sheet', { name: riddle.name })}
          </Link>
        </p>
        <div className="flex flex-wrap gap-3">
          {children}
          <Button variant="secondary" iconStart={<Share2 size={18} aria-hidden="true" />} onClick={() => void share()}>
            {t('share')}
          </Button>
        </div>
        <p role="status" className="m-0 text-ui text-ink-2 empty:hidden">
          {shared}
        </p>
      </section>
      <details className="border-t border-line">
        <summary className="flex min-h-11 cursor-pointer items-center text-ui font-medium text-ink">{t('allClues')}</summary>
        {/* La photo est déjà au-dessus. */}
        <div className="pt-2">
          <Clues riddle={riddle} copy={copy} count={totalOf(round) - 1} over />
        </div>
      </details>
    </div>
  );
}
