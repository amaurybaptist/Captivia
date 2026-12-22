'use client';

import { Suspense, useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Button, SectionHeader } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from '@/i18n/navigation';
import { isGuestUser } from '@/lib/guest';
import { quizLocale } from '@/lib/quiz/content';
import type { RankedRun } from '@/lib/quiz/ranked';
import { drawRound, practiceRound, type Round } from '@/lib/quiz/session';
import { dropLegacyRecords, readSeen, saveRound } from '@/lib/quiz/storage';
import type { Difficulty, QuizSettings } from '@/lib/quiz/types';
import FreeRound from './FreeRound';
import QuestionSkeleton from './QuestionSkeleton';
import QuizHome from './QuizHome';
import RankedRound from './RankedRound';
import { useQuestionLoader } from './useQuestions';

const PATH = '/jeu';
/** La partie ouverte est dans l'adresse : recharger la page y revient, « Précédent » en sort. */
const FREE = `${PATH}?partie=libre`;
const RANKED = `${PATH}?partie=classee`;

const noSubscription = () => () => undefined;
const useHydrated = () =>
  useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );

function Quiz({ owner }: { owner: string }) {
  const t = useTranslations('quiz');
  const locale = quizLocale(useLocale());
  const router = useRouter();
  const opened = useSearchParams().get('partie');
  const { user, token } = useAuth();
  const load = useQuestionLoader(locale);
  // Change à chaque partie ouverte : la précédente laisse la place, même depuis son écran de fin.
  const [roundNumber, setRoundNumber] = useState(0);
  const [ranked, setRanked] = useState<RankedRun | null>(null);
  const [rankedLevel, setRankedLevel] = useState<Difficulty>('easy');
  const [starting, setStarting] = useState(false);
  const [startFailed, setStartFailed] = useState(false);

  useEffect(dropLegacyRecords, []);

  const open = useCallback(
    (round: Round) => {
      saveRound(owner, round);
      setRoundNumber((n) => n + 1);
      if (opened !== 'libre') router.push(FREE);
    },
    [opened, owner, router],
  );
  const start = useCallback(
    async (settings: QuizSettings) => {
      setStarting(true);
      setStartFailed(false);
      try {
        open(drawRound(await load(settings), settings, readSeen(owner)));
      } catch {
        setStartFailed(true);
      } finally {
        setStarting(false);
      }
    },
    [load, open, owner],
  );
  const leave = useCallback(() => {
    setStartFailed(false);
    router.replace(PATH);
  }, [router]);

  const leaveRanked = useCallback(
    (difficulty: Difficulty = 'easy') => {
      setRankedLevel(difficulty);
      setRanked(null);
      leave();
    },
    [leave],
  );

  const rankedOpened = useCallback(() => setRanked(null), []);

  const account = user && token && !isGuestUser(user) ? token : null;
  const playingFree = opened === 'libre';
  const playingRanked = opened === 'classee' && account !== null;
  const playing = playingFree || playingRanked;

  return (
    <div className="cv-container grid gap-6 py-6 sm:py-8">
      <SectionHeader
        title={t(playingRanked ? 'rankedTitle' : 'title')}
        description={playing ? undefined : t('intro')}
        actions={
          playing ? (
            <Button variant="quiet" size="sm" onClick={leave}>
              {t('leave')}
            </Button>
          ) : undefined
        }
      />
      {playingFree ? (
        <div className="mx-auto w-full max-w-2xl">
          <FreeRound
            key={roundNumber}
            owner={owner}
            locale={locale}
            starting={starting}
            startFailed={startFailed}
            onStart={start}
            onPractice={(ids, settings) => open(practiceRound(ids, settings))}
            onLeave={leave}
          />
        </div>
      ) : playingRanked ? (
        <div className="mx-auto w-full max-w-2xl">
          <RankedRound token={account} locale={locale} initial={ranked} onOpened={rankedOpened} onLeave={leaveRanked} />
        </div>
      ) : (
        <QuizHome
          owner={owner}
          locale={locale}
          rankedLevel={rankedLevel}
          starting={starting}
          startFailed={startFailed}
          onStart={start}
          onResume={() => router.push(FREE)}
          onRanked={(run) => {
            setRanked(run);
            router.push(RANKED);
          }}
        />
      )}
    </div>
  );
}

function QuizFallback() {
  const t = useTranslations('quiz');
  return (
    <div className="cv-container grid gap-6 py-6 sm:py-8">
      <SectionHeader title={t('title')} description={t('intro')} />
      <QuestionSkeleton />
    </div>
  );
}

function QuizSession() {
  const { user, isLoading } = useAuth();
  const hydrated = useHydrated();
  if (!hydrated || isLoading) return <QuizFallback />;
  // Un compte partagé sur le même appareil garde ses parties et ses records à part.
  const owner = user ? String(user.id) : 'appareil';
  return <Quiz key={owner} owner={owner} />;
}

/** `useSearchParams` exige une frontière Suspense (export statique de l'app mobile). */
export default function QuizApp() {
  return (
    <Suspense fallback={<QuizFallback />}>
      <QuizSession />
    </Suspense>
  );
}
