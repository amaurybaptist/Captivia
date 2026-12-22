'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Alert, Button } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { loadAnimal } from '@/lib/quiz/content';
import { currentRankedRun, loadMyRank, submitRankedAnswer, type MyRank, type RankedAnswer, type RankedQuestion, type RankedRun } from '@/lib/quiz/ranked';
import type { AnsweredQuestion, Difficulty, QuizAnimal, QuizLocale, QuizQuestion } from '@/lib/quiz/types';
import QuestionBoard from './QuestionBoard';
import QuestionSkeleton from './QuestionSkeleton';
import RoundSummary from './RoundSummary';

const HIDDEN_ANIMAL: QuizAnimal = { taxon: '', name: '', sheetId: null, wikipediaUrl: '', adwUrl: null, image: null };

const openQuestion = ({ id, category, prompt, options }: RankedQuestion): QuizQuestion => ({
  id,
  theme: category,
  prompt,
  options,
  answer: null,
  explanation: '',
  animal: HIDDEN_ANIMAL,
});

async function review(row: RankedAnswer, locale: QuizLocale): Promise<AnsweredQuestion> {
  const animal = await loadAnimal(row.taxon, row.category, locale);
  const { answer, explanation, selected, correct } = row;
  return { question: { ...openQuestion(row), answer, explanation, animal }, selected, correct };
}

interface RankedRoundProps {
  token: string;
  locale: QuizLocale;
  /** Partie qui vient d'être créée ; sinon la partie en cours est relue sur le serveur. */
  initial: RankedRun | null;
  /** La partie créée est prise en charge : revenir sur cet écran la relit sur le serveur, où elle a avancé. */
  onOpened: () => void;
  /** Le niveau joué, pour montrer le bon classement au retour. */
  onLeave: (difficulty?: Difficulty) => void;
}

type View =
  | { step: 'loading' }
  | { step: 'none' }
  | { step: 'failed' }
  | { step: 'question'; question: RankedQuestion; since: number; sending: number | null; error: string | null; moved?: boolean }
  | { step: 'correction'; answered: AnsweredQuestion; next: RankedQuestion | null }
  | { step: 'finished'; answers: AnsweredQuestion[]; me: MyRank | null };

const viewOf = (run: RankedRun | null): View =>
  run?.question ? { step: 'question', question: run.question, since: Date.now(), sending: null, error: null } : { step: 'none' };

/** Partie classée : chaque réponse est corrigée par le serveur, qui garde la partie en cours. */
export default function RankedRound({ token, locale, initial: created, onOpened, onLeave }: RankedRoundProps) {
  const t = useTranslations('quiz');
  const [initial] = useState(created);
  const [run, setRun] = useState(initial);
  const [view, setView] = useState<View>(() => (initial ? viewOf(initial) : { step: 'loading' }));
  const [attempt, setAttempt] = useState(0);
  const moved = useRef(false);

  useEffect(onOpened, [onOpened]);

  useEffect(() => {
    if (initial && attempt === 0) return;
    let active = true;
    currentRankedRun(locale, token).then(
      (current) => {
        if (!active) return;
        setRun(current);
        const view = viewOf(current);
        setView(view.step === 'question' ? { ...view, moved: moved.current } : view);
      },
      () => active && setView({ step: 'failed' }),
    );
    return () => {
      active = false;
    };
  }, [attempt, initial, locale, token]);

  const theme = view.step === 'question' ? view.question.category : null;
  useEffect(() => {
    // La photo et le nom de l'animal sont prêts quand la correction arrive.
    if (theme) void loadAnimal('', theme, locale);
  }, [locale, theme]);

  const answer = useCallback(
    async (selected: number) => {
      if (!run || view.step !== 'question' || view.sending !== null) return;
      const { question, since } = view;
      setView({ ...view, sending: selected, error: null });
      try {
        const outcome = await submitRankedAnswer(run, { questionId: question.id, selected, locale, shownForMs: Date.now() - since }, token);
        const answered = await review(outcome.answer, locale);
        setRun({ ...run, score: outcome.score, completed: outcome.completed, question: outcome.question, answers: [...run.answers, outcome.answer] });
        setView({ step: 'correction', answered, next: outcome.question });
      } catch (error) {
        // Refusée par le serveur, et non perdue en route : la partie a avancé ailleurs, ou elle est close.
        if (error instanceof ApiError && (error.status === 409 || error.status === 404)) {
          moved.current = true;
          setView({ step: 'loading' });
          setAttempt((n) => n + 1);
        } else setView({ ...view, sending: null, moved: false, error: t('answerFailed') });
      }
    },
    [locale, run, t, token, view],
  );

  const next = useCallback(async () => {
    if (!run || view.step !== 'correction') return;
    if (view.next) {
      setView({ step: 'question', question: view.next, since: Date.now(), sending: null, error: null });
      return;
    }
    setView({ step: 'loading' });
    const [answers, me] = await Promise.all([Promise.all(run.answers.map((row) => review(row, locale))), loadMyRank(run.difficulty, token).catch(() => null)]);
    setView({ step: 'finished', answers, me });
  }, [locale, run, token, view]);

  if (view.step === 'loading') return <QuestionSkeleton />;
  if (view.step === 'failed' || view.step === 'none' || !run)
    return (
      <Alert
        severity="warning"
        title={t(view.step === 'failed' ? 'rankedLoadFailed' : 'rankedClosed')}
        action={
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              if (view.step !== 'failed') return onLeave();
              setView({ step: 'loading' });
              setAttempt((n) => n + 1);
            }}
          >
            {t(view.step === 'failed' ? 'retry' : 'backHome')}
          </Button>
        }
      />
    );

  if (view.step === 'finished')
    return (
      <RoundSummary
        answers={view.answers}
        note={view.me?.best ? t('rankedResult', { rank: view.me.best.rank, best: view.me.best.score, total: view.me.best.total }) : undefined}
      >
        <Button onClick={() => onLeave(run.difficulty)}>{t('seeRanking')}</Button>
      </RoundSummary>
    );

  const correction = view.step === 'correction';
  return (
    <div className="grid gap-4">
      {view.step === 'question' && view.moved ? (
        <p role="status" className="m-0 text-ui text-ink-2">
          {t('rankedMoved')}
        </p>
      ) : null}
      <QuestionBoard
        game="questions"
        difficulty={run.difficulty}
        question={correction ? view.answered.question : openQuestion(view.question)}
        position={run.answers.length + (correction ? 0 : 1)}
        total={run.total}
        score={run.score}
        selected={correction ? view.answered.selected : view.sending}
        pending={!correction && view.sending !== null}
        last={correction && !view.next}
        onAnswer={answer}
        onNext={next}
      />
      {view.step === 'question' && view.error ? (
        <p role="alert" className="m-0 text-ui font-medium text-danger">
          {view.error}
        </p>
      ) : null}
    </div>
  );
}
