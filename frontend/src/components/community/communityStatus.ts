'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { api } from '@/lib/api';
import { communityApi, moderationApi } from '@/lib/community';
import { useCommunity } from './CommunityGate';

/** Ce que la navigation du volet annonce : activité et messages non lus et, pour l'équipe, décisions en attente. */
export interface CommunityStatus {
  unread: number;
  /** Messages non lus et demandes de contact. */
  messages: number;
  /** Dont les demandes de contact. */
  requests: number;
  isOperator: boolean;
  /** Signalements, membres et messages signalés, recours ouverts. */
  pending: number;
}

const EMPTY: CommunityStatus = { unread: 0, messages: 0, requests: 0, isOperator: false, pending: 0 };
/** Un retour sur l'onglet relit les compteurs, au plus une fois par demi-minute. */
const STALE_MS = 30_000;

let status = EMPTY;
let owner: string | null = null;
let loadedAt = 0;
const listeners = new Set<() => void>();

function update(token: string, next: Partial<CommunityStatus>) {
  if (token !== owner) return;
  status = { ...status, ...next };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Relit les compteurs ; un échec laisse les derniers connus (la navigation reste utilisable). */
export async function refreshCommunityStatus(token: string): Promise<void> {
  if (owner !== token) {
    owner = token;
    status = EMPTY;
  }
  loadedAt = Date.now();
  await Promise.all([
    communityApi
      .unreadActivity(token)
      .then(({ count }) => update(token, { unread: count }))
      .catch(() => undefined),
    communityApi
      .unreadMessages(token)
      .then(({ unread, requests }) => update(token, { messages: unread + requests, requests }))
      .catch(() => undefined),
    api
      .getProfile(token)
      .then(async (profile: { role?: string } | null) => {
        const isOperator = profile?.role === 'OPERATOR';
        update(token, { isOperator });
        if (!isOperator) return;
        const { reports, members, appeals, messages = 0 } = await moderationApi.counts(token);
        update(token, { pending: reports + members + appeals + messages });
      })
      .catch(() => undefined),
  ]);
}

/** Nombre renvoyé par l'API après une lecture : la pastille change sans autre requête. */
export function setUnreadActivity(token: string, unread: number): void {
  update(token, { unread });
}

/** Conversation lue, acceptée ou supprimée : le nombre exact vient de l'API. */
export function refreshUnreadMessages(token: string): void {
  communityApi
    .unreadMessages(token)
    .then(({ unread, requests }) => update(token, { messages: unread + requests, requests }))
    .catch(() => undefined);
}

export function useCommunityStatus(): CommunityStatus {
  const { token, isGuest } = useCommunity();
  const current = useSyncExternalStore(subscribe, () => status, () => EMPTY);

  useEffect(() => {
    if (isGuest) return;
    if (owner !== token || Date.now() - loadedAt > STALE_MS) void refreshCommunityStatus(token);
    const onFocus = () => {
      if (document.visibilityState !== 'hidden' && Date.now() - loadedAt > STALE_MS) void refreshCommunityStatus(token);
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [token, isGuest]);

  return isGuest ? EMPTY : current;
}

/** Tests uniquement : oublie les compteurs. */
export function resetCommunityStatusForTests(): void {
  status = EMPTY;
  owner = null;
  loadedAt = 0;
}
