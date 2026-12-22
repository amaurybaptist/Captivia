'use client';

import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { SectionHeader, Skeleton, SkeletonGroup } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from '@/i18n/navigation';
import { drawFreeRound, newRound, type GameRound, type RoundKind } from '@/lib/habitat/game/round';
import { GAME_PATH, PLAY_HREF } from '@/lib/habitat/game/path';
import { dayOf } from '@/lib/habitat/game/scenario';
import { readRound, saveRound } from '@/lib/habitat/game/storage';
import type { Scope } from '@/lib/habitat/game/types';
import { GameHome } from './GameHome';
import { GamePlay } from './GamePlay';

const noSubscription = () => () => undefined;
const useHydrated = () =>
  useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );

const kindOf = (value: string | null): RoundKind | null => (value === 'jour' ? 'daily' : value === 'libre' ? 'free' : null);

function Game({ owner }: { owner: string }) {
  const t = useTranslations('habitatGame');
  const router = useRouter();
  const opened = kindOf(useSearchParams().get('partie'));
  const [today, setToday] = useState(() => dayOf(new Date()));
  // Une page restée ouverte la nuit propose l'habitat du nouveau jour ; une partie commencée n'est pas touchée.
  useEffect(() => {
    const refresh = () => document.visibilityState === 'visible' && setToday(dayOf(new Date()));
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, []);
  // Change à chaque partie ouverte : la précédente laisse la place, même depuis son bilan.
  const [draw, setDraw] = useState(0);

  // Ouverte depuis l'accueil du jeu : quitter revient en arrière, sans laisser deux fois l'accueil dans l'historique.
  const pushed = useRef(false);
  const leave = useCallback(() => {
    if (pushed.current) router.back();
    else router.replace(GAME_PATH);
    pushed.current = false;
  }, [router]);
  const open = useCallback(
    (kind: RoundKind, round?: GameRound) => {
      if (round) saveRound(kind, owner, round);
      setToday(dayOf(new Date()));
      setDraw((n) => n + 1);
      if (opened === null) {
        pushed.current = true;
        router.push(PLAY_HREF[kind]);
      }
      if (opened !== null && opened !== kind) router.replace(PLAY_HREF[kind]);
    },
    [opened, owner, router],
  );
  const startFree = useCallback((scope: Scope) => open('free', drawFreeRound(scope, readRound('free', owner, today))), [open, owner, today]);

  // De retour à l'accueil du jeu, le clavier et le lecteur d'écran repartent du titre.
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

  return (
    <div ref={page} className="cv-container grid grid-cols-[minmax(0,1fr)] gap-6 py-6 sm:py-8 [&_h1]:outline-none">
      <SectionHeader title={t('title')} description={opened ? undefined : t('intro')} />
      {opened ? (
        <OpenRound key={`${opened}-${draw}`} kind={opened} owner={owner} today={today} onNewRound={startFree} onResumeFree={() => open('free')} onLeave={leave} />
      ) : (
        <GameHome key={today} owner={owner} today={today} onDaily={() => open('daily')} onStart={startFree} onResume={() => open('free')} />
      )}
    </div>
  );
}

/** Reprend la partie enregistrée ; l'habitat du jour commence tout seul, une partie libre se choisit à l'accueil. */
function OpenRound({ kind, owner, today, onNewRound, onResumeFree, onLeave }: { kind: RoundKind; owner: string; today: string; onNewRound: (scope: Scope) => void; onResumeFree: () => void; onLeave: () => void }) {
  const [initial] = useState(() => readRound(kind, owner, today) ?? (kind === 'daily' ? newRound('daily', today) : null));
  // Depuis le bilan du jour, une partie libre en cours se reprend : elle ne s'efface pas sans prévenir.
  const [pending] = useState(() => {
    const free = kind === 'daily' ? readRound('free', owner, today) : null;
    return free !== null && free.phase !== 'finished';
  });
  const change = useCallback((round: GameRound) => saveRound(kind, owner, round), [kind, owner]);
  useEffect(() => {
    if (!initial) onLeave();
  }, [initial, onLeave]);
  return initial ? <GamePlay initial={initial} onChange={change} onNewRound={() => onNewRound(initial.scope)} onResumeFree={pending ? onResumeFree : null} onLeave={onLeave} /> : <GameSkeleton />;
}

function GameSkeleton() {
  const t = useTranslations('habitatStudio');
  return (
    <SkeletonGroup label={t('scene.loading')} className="grid gap-4 lg:grid-cols-2">
      <Skeleton className="h-64 w-full" />
      <Skeleton className="h-64 w-full" />
    </SkeletonGroup>
  );
}

function GameFallback() {
  const t = useTranslations('habitatGame');
  return (
    <div className="cv-container grid gap-6 py-6 sm:py-8">
      <SectionHeader title={t('title')} description={t('intro')} />
      <GameSkeleton />
    </div>
  );
}

function GameSession() {
  const { user, isLoading } = useAuth();
  const hydrated = useHydrated();
  if (!hydrated || isLoading) return <GameFallback />;
  // Un compte partagé sur le même appareil garde ses parties à part.
  const owner = user ? String(user.id) : 'appareil';
  return <Game key={owner} owner={owner} />;
}

/** Jeu « Qu'est-ce qui cloche ? » : public, sans compte. `useSearchParams` exige une frontière Suspense (export mobile). */
export default function HabitatGame() {
  return (
    <Suspense fallback={<GameFallback />}>
      <GameSession />
    </Suspense>
  );
}
