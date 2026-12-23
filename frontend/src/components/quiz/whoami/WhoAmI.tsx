'use client';

import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Alert, Button, Card, SectionHeader } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from '@/i18n/navigation';
import { localDayKey } from '@/lib/dates';
import { quizLocale } from '@/lib/quiz/locale';
import { loadRiddles } from '@/lib/quiz/who-am-i/catalog';
import { dailyRiddle, freeRiddles } from '@/lib/quiz/who-am-i/daily';
import { resultOf, startRound } from '@/lib/quiz/who-am-i/engine';
import { loadWhoAmICopy, type WhoAmICopy } from '@/lib/quiz/who-am-i/i18n';
import { resultLine } from '@/lib/quiz/who-am-i/share';
import { readRiddleRound, saveRiddleRound, type Mode, type Saved } from '@/lib/quiz/who-am-i/storage';
import type { Riddle } from '@/lib/quiz/who-am-i/types';
import QuestionSkeleton from '../QuestionSkeleton';
import RiddleRound from './RiddleRound';

const PATH = '/jeu/qui-suis-je';
const PLAY: Record<Mode, string> = { daily: `${PATH}?partie=jour`, free: `${PATH}?partie=libre` };
const modeOf = (value: string | null): Mode | null => (value === 'jour' ? 'daily' : value === 'libre' ? 'free' : null);

const noSubscription = () => () => undefined;
const useHydrated = () => useSyncExternalStore(noSubscription, () => true, () => false);

interface Loaded {
  riddles: Riddle[];
  copy: WhoAmICopy;
}

function useRiddles() {
  const locale = quizLocale(useLocale());
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; data: Loaded | null } | null>(null);
  const key = `${locale}:${attempt}`;
  useEffect(() => {
    let active = true;
    Promise.all([loadRiddles(locale), loadWhoAmICopy(locale)]).then(
      ([riddles, copy]) => active && setLoaded({ key, data: { riddles, copy } }),
      () => active && setLoaded({ key, data: null }),
    );
    return () => {
      active = false;
    };
  }, [key, locale]);
  const current = loaded?.key === key ? loaded : null;
  return { locale, data: current?.data ?? null, failed: current !== null && current.data === null, retry: () => setAttempt((n) => n + 1) };
}

function Game({ owner }: { owner: string }) {
  const t = useTranslations('whoAmI');
  const router = useRouter();
  const opened = modeOf(useSearchParams().get('partie'));
  const { locale, data, failed, retry } = useRiddles();
  const [today, setToday] = useState(() => localDayKey(new Date()));
  // Une page restée ouverte la nuit propose l'énigme du nouveau jour.
  useEffect(() => {
    const refresh = () => document.visibilityState === 'visible' && setToday(localDayKey(new Date()));
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, []);
  const [daily, setDaily] = useState<Saved | null>(() => readRiddleRound('daily', owner, today));
  const [free, setFree] = useState<Saved | null>(() => readRiddleRound('free', owner));
  const todays = data ? dailyRiddle(data.riddles, today) : null;

  // Ouverte depuis l'accueil du jeu : quitter revient en arrière, sans doubler l'historique.
  const pushed = useRef(false);
  const open = useCallback(
    (mode: Mode) => {
      if (opened === null) {
        pushed.current = true;
        router.push(PLAY[mode]);
      } else if (opened !== mode) router.replace(PLAY[mode]);
    },
    [opened, router],
  );
  const leave = () => {
    if (pushed.current) router.back();
    else router.replace(PATH);
    pushed.current = false;
  };

  const store = useCallback(
    (mode: Mode, saved: Saved) => {
      saveRiddleRound(mode, owner, saved);
      (mode === 'daily' ? setDaily : setFree)(saved);
    },
    [owner],
  );
  const newFree = () => {
    if (!data) return;
    const recent = free?.recent ?? [];
    const exclude = [...recent, ...(todays ? [todays.riddle.id] : [])];
    const [riddle] = freeRiddles(data.riddles, 1, { exclude });
    store('free', { round: startRound(riddle), recent: [...recent, riddle.id] });
    open('free');
  };

  const dailyRound = todays && daily?.date === today && daily.round.riddleId === todays.riddle.id ? daily.round : null;
  const riddleOf = (id: string | undefined) => data?.riddles.find((riddle) => riddle.id === id);
  const freeRound = riddleOf(free?.round.riddleId) ? free!.round : null;

  // Adresse d'une partie qui n'existe pas encore : l'énigme du jour commence, sinon retour à l'accueil.
  const round = opened === 'daily' ? (todays ? (dailyRound ?? startRound(todays.riddle)) : null) : opened === 'free' ? freeRound : null;
  const riddle = opened === 'daily' ? todays?.riddle : riddleOf(freeRound?.riddleId);
  const orphan = data !== null && opened !== null && !round;
  useEffect(() => {
    if (orphan) router.replace(PATH);
  }, [orphan, router]);

  // De retour à l'accueil, le clavier et le lecteur d'écran repartent du titre.
  const page = useRef<HTMLDivElement>(null);
  const before = useRef(opened);
  useEffect(() => {
    if (before.current && !opened) {
      const title = page.current?.querySelector('h1');
      title?.setAttribute('tabindex', '-1');
      title?.focus({ preventScroll: true });
    }
    before.current = opened;
  }, [opened]);

  const statusOf = (saved: Saved['round'], copy: WhoAmICopy) => {
    const result = resultOf(saved);
    return result ? resultLine(result, copy) : null;
  };
  const resumable = freeRound?.status === 'playing' ? freeRound : null;

  return (
    <div ref={page} className="cv-container grid grid-cols-[minmax(0,1fr)] gap-6 py-6 sm:py-8 [&_h1]:outline-none">
      <SectionHeader
        title={t('title')}
        description={opened ? undefined : t('intro')}
        actions={
          opened && round?.status === 'playing' ? (
            <Button variant="quiet" size="sm" onClick={leave}>
              {t('leave')}
            </Button>
          ) : undefined
        }
      />
      {failed ? (
        <Alert severity="warning" title={t('loadFailed')} action={<Button size="sm" variant="secondary" onClick={retry}>{t('retry')}</Button>} />
      ) : !data ? (
        <div className="mx-auto w-full max-w-2xl">
          <QuestionSkeleton />
        </div>
      ) : opened && round && riddle ? (
        <div className="mx-auto w-full max-w-2xl">
          <RiddleRound
            key={`${opened}:${riddle.id}`}
            riddle={riddle}
            riddles={data.riddles}
            copy={data.copy}
            locale={locale}
            round={round}
            number={opened === 'daily' ? todays!.number : undefined}
            onChange={(after) => store(opened, opened === 'daily' ? { round: after, date: today } : { round: after, recent: free?.recent })}
          >
            <Button onClick={newFree}>{t(opened === 'daily' ? 'tryFree' : 'again')}</Button>
            <Button variant="quiet" onClick={leave}>
              {t('back')}
            </Button>
          </RiddleRound>
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          {todays ? (
            // Toujours le même décor : il ne doit rien souffler de la réponse.
            <Card as="section" place="garden" title={t('daily.title')} titleId="who-daily">
              <div className="grid gap-4">
                <div className="grid gap-1">
                  <p className="m-0 font-mono text-ui text-ink">{t('number', { number: todays.number })}</p>
                  <p className="m-0 max-w-prose text-body text-ink">{(dailyRound && statusOf(dailyRound, data.copy)) || t('daily.text')}</p>
                </div>
                <Button variant={dailyRound && dailyRound.status !== 'playing' ? 'secondary' : 'primary'} className="w-full sm:w-auto sm:justify-self-start" onClick={() => open('daily')}>
                  {t(!dailyRound ? 'daily.start' : dailyRound.status === 'playing' ? 'daily.resume' : 'daily.review')}
                </Button>
              </div>
            </Card>
          ) : null}
          <Card as="section" title={t('free.title')} titleId="who-free">
            <div className="grid gap-4">
              <p className="m-0 max-w-prose text-body text-ink">{t('free.text')}</p>
              <div className="flex flex-wrap items-center gap-3">
                {resumable ? <Button variant="secondary" onClick={() => open('free')}>{t('free.resume')}</Button> : null}
                <Button variant={todays && dailyRound?.status !== 'found' && dailyRound?.status !== 'lost' ? 'secondary' : 'primary'} className="w-full sm:w-auto" onClick={newFree}>
                  {t('free.start')}
                </Button>
              </div>
              {resumable ? <p className="m-0 text-ui text-ink-2">{t('free.replaces')}</p> : null}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

function Fallback() {
  const t = useTranslations('whoAmI');
  return (
    <div className="cv-container grid gap-6 py-6 sm:py-8">
      <SectionHeader title={t('title')} description={t('intro')} />
      <QuestionSkeleton />
    </div>
  );
}

function Session() {
  const { user, isLoading } = useAuth();
  const hydrated = useHydrated();
  if (!hydrated || isLoading) return <Fallback />;
  const owner = user ? String(user.id) : 'appareil';
  return <Game key={owner} owner={owner} />;
}

/** `useSearchParams` exige une frontière Suspense (export statique de l'app mobile). */
export default function WhoAmI() {
  return (
    <Suspense fallback={<Fallback />}>
      <Session />
    </Suspense>
  );
}
