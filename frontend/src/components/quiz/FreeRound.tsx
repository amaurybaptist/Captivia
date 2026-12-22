'use client';

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Pause } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Alert, Button } from '@/components/ui';
import { answeredQuestions, currentIndex, presentQuestion, reduceRound, scoreOf, type Round } from '@/lib/quiz/session';
import { markSeen, readBest, readRound, saveBest, saveRound } from '@/lib/quiz/storage';
import type { QuizLocale, QuizSettings } from '@/lib/quiz/types';
import QuestionBoard from './QuestionBoard';
import QuestionSkeleton from './QuestionSkeleton';
import RoundSummary from './RoundSummary';
import RoundTimer from './RoundTimer';
import { useQuestions } from './useQuestions';

interface FreeRoundProps {
  owner: string;
  locale: QuizLocale;
  starting: boolean;
  startFailed: boolean;
  onStart: (settings: QuizSettings) => void;
  onPractice: (ids: string[], settings: QuizSettings) => void;
  onLeave: () => void;
}

/** Partie libre enregistrée sur l'appareil ; sans partie à reprendre, retour à l'accueil du quiz. */
export default function FreeRound(props: FreeRoundProps) {
  const { owner, onLeave } = props;
  const [initial] = useState(() => readRound(owner));
  useEffect(() => {
    if (!initial) onLeave();
  }, [initial, onLeave]);
  return initial ? <PlayedRound {...props} initial={initial} /> : <QuestionSkeleton />;
}

/** La partie est corrigée sur l'appareil et enregistrée à chaque étape. */
function PlayedRound({ owner, initial, locale, starting, startFailed, onStart, onPractice, onLeave }: FreeRoundProps & { initial: Round }) {
  const t = useTranslations('quiz');
  const [round, dispatch] = useReducer(reduceRound, initial);
  const [record, setRecord] = useState<{ best: number; previous: number | null } | null>(() => {
    // Partie déjà finie, retrouvée en revenant d'une fiche : son score est enregistré, sans annonce de record.
    const best = initial.phase === 'finished' && !initial.practice ? readBest(owner, initial.settings) : null;
    return best === null ? null : { best, previous: best };
  });
  const { content, failed, retry } = useQuestions(round.settings, locale);
  const remaining = useRef(initial.remainingMs);
  const { settings, phase } = round;
  const timed = round.remainingMs !== null;
  const started = round.answers.length > 0 || (settings.pace !== 'free' && round.remainingMs! < settings.pace * 1000);

  useEffect(() => saveRound(owner, round), [owner, round]);

  const finish = useCallback(
    (ended: Round) => {
      if (!ended.practice) setRecord(saveBest(owner, ended.settings, scoreOf(ended)));
    },
    [owner],
  );
  const act = useCallback(
    (action: Parameters<typeof reduceRound>[1]) => {
      const after = reduceRound(round, action);
      remaining.current = after.remainingMs;
      dispatch(action);
      if (after.phase === 'finished' && phase !== 'finished') finish(after);
    },
    [finish, phase, round],
  );

  const item = round.items[Math.min(currentIndex(round), round.items.length - 1)];
  const source = content?.get(item.id);
  const question = useMemo(() => (source ? presentQuestion(source, item.order) : null), [source, item]);

  const answer = useCallback(
    (selected: number) => {
      if (phase !== 'question' || !content) return;
      const { game, theme, difficulty } = settings;
      const pool = [...content.values()].filter((row) => row.difficulty === difficulty && (game === 'photos' || theme === 'all' || row.theme === theme));
      markSeen(owner, [item.id], pool.map(({ id }) => id));
      act({ type: 'answer', selected, remainingMs: remaining.current });
    },
    [act, content, item, owner, phase, settings],
  );
  const next = useCallback(() => act({ type: 'next' }), [act]);
  const pause = useCallback(() => act({ type: 'pause', remainingMs: remaining.current }), [act]);

  // Partie enregistrée avec une question retirée depuis : la partie s'arrête proprement.
  const missing = content !== null && !source;
  if (failed || missing)
    return (
      <Alert
        severity="warning"
        title={t(missing ? 'roundOutdated' : 'loadFailed')}
        action={
          <Button size="sm" variant="secondary" onClick={missing ? () => { saveRound(owner, null); onLeave(); } : retry}>
            {t(missing ? 'backHome' : 'retry')}
          </Button>
        }
      />
    );
  if (!content || !question) return <QuestionSkeleton />;

  if (phase === 'finished') {
    const answers = answeredQuestions(round, content);
    const missed = answers.filter(({ correct }) => !correct).map(({ question: { id } }) => id);
    return (
      <RoundSummary
        answers={answers}
        photos={settings.game === 'photos'}
        lead={round.practice ? t('practiceDone') : round.timedOut ? t('timeUp') : undefined}
        note={
          record
            ? record.previous !== null && record.best > record.previous
              ? t('newBest', { previous: record.previous })
              : t('best', { score: record.best })
            : undefined
        }
      >
        <Button onClick={() => onStart(settings)} loading={starting}>
          {t('newRound')}
        </Button>
        {missed.length ? (
          <Button variant="secondary" onClick={() => onPractice(missed, settings)}>
            {t('replayMissed', { count: missed.length })}
          </Button>
        ) : null}
        <Button variant="quiet" onClick={onLeave}>
          {t('changeSettings')}
        </Button>
        {startFailed ? (
          <p role="alert" className="m-0 w-full text-ui text-danger">
            {t('loadFailed')}
          </p>
        ) : null}
      </RoundSummary>
    );
  }

  return (
    <QuestionBoard
      game={settings.game}
      difficulty={settings.difficulty}
      question={question}
      position={currentIndex(round) + 1}
      total={timed ? undefined : round.items.length}
      score={scoreOf(round)}
      selected={phase === 'feedback' ? round.answers.at(-1)! : null}
      last={round.answers.length === round.items.length}
      onAnswer={answer}
      onNext={next}
      timer={
        round.remainingMs !== null ? (
          <div className="flex items-center gap-1">
            {phase === 'question' ? (
              <Button variant="quiet" size="sm" onClick={pause} aria-label={t('pause')} title={t('pause')}>
                <Pause size={18} strokeWidth={1.75} aria-hidden="true" />
              </Button>
            ) : null}
            <RoundTimer
              key={`${round.answers.length}:${phase}`}
              from={round.remainingMs}
              running={phase === 'question'}
              onTick={(left) => {
                // Chaque seconde écoulée est enregistrée : recharger la page ne rend pas de temps.
                if (Math.ceil(left / 1000) !== Math.ceil((remaining.current ?? 0) / 1000)) saveRound(owner, { ...round, remainingMs: left });
                remaining.current = left;
              }}
              onEnd={() => act({ type: 'timeout' })}
              onPause={(left) => act({ type: 'pause', remainingMs: left })}
            />
          </div>
        ) : undefined
      }
    >
      {phase === 'paused' ? (
        <div className="grid justify-items-start gap-3 rounded-card border border-dashed border-line-strong px-5 py-8">
          <h2 id="quiz-question" tabIndex={-1} className="m-0 font-display text-h3 font-semibold text-ink outline-none">
            {t(started ? 'paused' : 'ready')}
          </h2>
          <p className="m-0 max-w-prose text-body text-ink-2">{t('timerRules')}</p>
          <Button onClick={() => act({ type: 'resume' })}>{t(started ? 'resume' : 'startTimer')}</Button>
        </div>
      ) : undefined}
    </QuestionBoard>
  );
}
