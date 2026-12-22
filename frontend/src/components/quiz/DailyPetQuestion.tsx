'use client';

import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ChevronDown, Check, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Button, cx } from '@/components/ui';
import { localDayKey } from '@/lib/dates';
import { quizLocale } from '@/lib/quiz/content';
import type { CompanionQuestion } from '@/lib/quiz/companions/types';
import CompanionLink from './CompanionLink';

export interface PetForQuestion {
  id: string;
  name: string;
  speciesId: number;
  scientificName?: string | null;
  class?: string | null;
  category?: string | null;
}

/** Ce qui est gardé pour la journée : refermée, ou la réponse donnée. Aucune série, aucun score. */
interface Today {
  date: string;
  closed?: boolean;
  /** Identifiant de la question et réponse choisie (rang dans la banque). */
  id?: string;
  selected?: number;
}

const key = (owner: string) => `captivia:daily-question:v1:${owner}`;

function read(owner: string, date: string): Today {
  try {
    const saved = JSON.parse(localStorage.getItem(key(owner)) ?? 'null') as Today | null;
    return saved?.date === date ? saved : { date };
  } catch {
    return { date };
  }
}

function write(owner: string, value: Today): void {
  try {
    localStorage.setItem(key(owner), JSON.stringify(value));
  } catch {
    // Sans stockage, le choix tient le temps de la visite.
  }
}

interface Asked {
  pet: PetForQuestion;
  question: CompanionQuestion;
  href: string | null;
  order: number[];
}

/**
 * Une question facultative sur l'un de ses animaux, repliée sous les soins. La banque n'est chargée
 * qu'après la page, et rien ne paraît si aucune question ne concerne ces animaux.
 */
export default function DailyPetQuestion({ pets, owner }: { pets: PetForQuestion[]; owner: string }) {
  const t = useTranslations('dailyQuestion');
  const locale = quizLocale(useLocale());
  const [today, setToday] = useState<Today>(() => read(owner, localDayKey(new Date())));
  const { date } = today;
  const [asked, setAsked] = useState<Asked | null>(null);
  // La page se redessine souvent : seule une liste d'animaux différente refait le tirage.
  const signature = JSON.stringify(pets);
  const result = useRef<HTMLParagraphElement>(null);

  // Une app laissée ouverte la nuit repart sur la question du nouveau jour.
  useEffect(() => {
    const refresh = () => {
      const now = localDayKey(new Date());
      if (document.visibilityState === 'visible') setToday((current) => (current.date === now ? current : read(owner, now)));
    };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [owner]);

  useEffect(() => {
    if (today.closed || signature === '[]') return;
    let active = true;
    const load = async () => {
      const [{ loadCompanionQuestions }, { dailyQuestionForAnimals }, { companionLink }, { drawOrder, seededRandom }] = await Promise.all([
        import('@/lib/quiz/companions/bank'),
        import('@/lib/quiz/companions/daily'),
        import('@/lib/quiz/companions/round'),
        import('@/lib/quiz/draw'),
      ]);
      const found = dailyQuestionForAnimals(await loadCompanionQuestions(locale), JSON.parse(signature) as PetForQuestion[], date);
      if (!active) return;
      setAsked(
        found && {
          pet: found.animal,
          question: found.question,
          href: companionLink(found.question, found.animal),
          order: drawOrder(found.question.options.map((_, index) => index), seededRandom(`${date}:${found.question.id}`)),
        },
      );
    };
    // Hors ligne sans la banque : la page reste telle quelle.
    const timer = setTimeout(() => void load().catch(() => {}), 1200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [date, locale, signature, today.closed]);

  if (today.closed || !asked) return null;
  const { pet, question, href, order } = asked;
  const selected = today.id === question.id && today.selected !== undefined ? today.selected : null;
  const good = selected === question.answer;
  const answer = (index: number) => {
    // Les réponses disparaissent : le clavier et le lecteur d'écran passent à la correction.
    flushSync(() => save({ id: question.id, selected: index }));
    result.current?.focus();
  };
  const save = (change: Partial<Today>) => {
    const next = { ...today, ...change };
    write(owner, next);
    setToday(next);
  };

  return (
    <div className="relative w-full max-w-2xl border-y border-line">
      <details className="group">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 pr-12 text-ui font-medium text-ink [&::-webkit-details-marker]:hidden">
          <ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" className="shrink-0 -rotate-90 text-ink-2 group-open:rotate-0" />
          {t('title', { name: pet.name })}
        </summary>
        <div className="grid gap-3 pt-1 pb-4">
          <p className="m-0 text-body text-ink">{question.prompt}</p>
          {selected === null ? (
            <ul className="m-0 grid list-none gap-2 p-0">
              {order.map((index) => (
                <li key={index} className="grid">
                  <button type="button" onClick={() => answer(index)} className="min-h-11 rounded-control border border-line-field bg-surface px-3 py-2 text-left text-body text-ink transition-colors hover:border-accent hover:bg-sunken">
                    {question.options[index]}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className={cx('grid gap-2 border-l-2 pl-3', good ? 'border-ok' : 'border-accent')}>
              <p ref={result} tabIndex={-1} className="m-0 flex items-start gap-2 text-body font-semibold text-ink outline-none">
                {good ? <Check size={20} strokeWidth={2.25} aria-hidden="true" className="mt-0.5 shrink-0 text-ok" /> : null}
                {good ? t('right') : t('answer', { answer: question.options[question.answer] })}
              </p>
              <p className="m-0 text-body text-ink">{question.explanation}</p>
              <p className="m-0 text-ui text-ink-2">{question.didYouKnow}</p>
              {href ? (
                <p className="m-0">
                  <CompanionLink href={href} />
                </p>
              ) : null}
            </div>
          )}
        </div>
      </details>
      <Button variant="quiet" size="sm" className="absolute top-0.5 right-0" aria-label={t('close')} title={t('close')} onClick={() => save({ closed: true })}>
        <X size={18} strokeWidth={1.75} aria-hidden="true" />
      </Button>
    </div>
  );
}
