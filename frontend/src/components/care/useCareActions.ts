'use client';

import { useCallback, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  AgendaApiError,
  putOccurrence,
  putOccurrences,
  type AgendaItem,
  type OccurrenceInput,
  type OccurrenceResult,
} from '@/lib/agenda';
import { notifyCareChanged } from '@/lib/care-events';
import { formatTime } from '@/lib/zoned-time';
import type { AgendaPatches } from './useAgenda';

/** Taille maximale d'un envoi groupé (limite de l'API). */
const BATCH = 100;

export interface CareFeedback {
  id: number;
  text: string;
  error?: boolean;
  /** Remet les soins comme avant. */
  undo?: () => void;
}

export interface CareActions {
  mark: (items: AgendaItem[], status: 'done' | 'skipped' | 'pending') => Promise<boolean>;
  snooze: (item: AgendaItem, minutes: number) => Promise<boolean>;
  feedback: CareFeedback | null;
  announce: (text: string, error?: boolean) => void;
  dismiss: () => void;
}

interface Options {
  token: string | null;
  timeZone: string | undefined;
  patch: (patches: AgendaPatches) => void;
  reload: () => Promise<unknown>;
}

type State = Pick<AgendaItem, 'status' | 'late' | 'snoozedUntil'>;

interface Change {
  /** Soin tel qu'il était : sert d'état de repli si l'envoi échoue. */
  item: AgendaItem;
  /** Ce qu'il devient à l'écran, sans attendre la réponse. */
  next: State;
  status: OccurrenceInput['status'];
  snoozeMinutes?: OccurrenceInput['snoozeMinutes'];
}

const stateOf = ({ status, late, snoozedUntil }: AgendaItem): State => ({ status, late, snoozedUntil });

/**
 * Cocher, ignorer, annuler, reporter : l'écran change tout de suite, l'API suit, et chaque action
 * peut être annulée. Les envois se suivent un par un, dans l'ordre des gestes.
 */
export function useCareActions({ token, timeZone, patch, reload }: Options): CareActions {
  const t = useTranslations('care.feedback');
  const locale = useLocale();
  const [feedback, setFeedback] = useState<CareFeedback | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef(new Map<string, number>());
  const counter = useRef(0);

  const show = useCallback((next: Omit<CareFeedback, 'id'>) => setFeedback({ ...next, id: ++counter.current }), []);
  const dismiss = useCallback(() => setFeedback(null), []);

  const run = useCallback(
    async (changes: Change[]): Promise<OccurrenceResult[] | null> => {
      if (!token || changes.length === 0) return null;
      const operation = ++counter.current;
      for (const { item } of changes) latest.current.set(item.id, operation);
      patch(new Map(changes.map(({ item, next }) => [item.id, next])));
      // Un geste plus récent sur le même soin garde la main sur ce qui s'affiche.
      const current = (id: string) => latest.current.get(id) === operation;

      const inputs = changes.map(
        ({ item, status, snoozeMinutes }): OccurrenceInput => ({
          type: item.type,
          sourceId: item.sourceId,
          scheduledAt: item.date,
          status,
          ...(snoozeMinutes === undefined ? {} : { snoozeMinutes }),
        }),
      );
      const send = async (): Promise<OccurrenceResult[]> => {
        if (inputs.length === 1) return [(await putOccurrence(token, inputs[0])).occurrence];
        const results: OccurrenceResult[] = [];
        for (let i = 0; i < inputs.length; i += BATCH) {
          results.push(...(await putOccurrences(token, inputs.slice(i, i + BATCH))).occurrences);
        }
        return results;
      };
      const sent = queue.current.then(send);
      queue.current = sent.catch(() => undefined);
      try {
        const results = await sent;
        patch(
          new Map(
            results
              .filter(({ id }) => current(id))
              .map(({ id, status, eventId, snoozedUntil }) => [id, { status, eventId, snoozedUntil }]),
          ),
        );
        notifyCareChanged();
        return results;
      } catch (err) {
        patch(new Map(changes.filter(({ item }) => current(item.id)).map(({ item }) => [item.id, stateOf(item)])));
        const gone = err instanceof AgendaApiError && err.status === 404;
        show({ text: t(gone ? 'changed' : 'failed'), error: true });
        // Au-delà d'un envoi, les premiers ont pu passer : seule l'API sait ce qui est enregistré.
        if (gone || changes.length > BATCH) void reload();
        return null;
      }
    },
    [token, patch, reload, show, t],
  );

  /** Remet des soins dans l'état où ils étaient avant `changes`. */
  const revert = useCallback(
    async (changes: Change[]) => {
      const undone = await run(
        changes.map(({ item, next, snoozeMinutes }) => ({
          item: { ...item, ...next },
          next: { ...stateOf(item), snoozedUntil: null },
          status: item.status === 'done' ? 'done' : item.status === 'pending' ? 'pending' : 'skipped',
          ...(snoozeMinutes ? { snoozeMinutes: null } : {}),
        })),
      );
      if (undone) show({ text: t('restored', { count: changes.length, title: changes[0].item.title }) });
    },
    [run, show, t],
  );

  const mark = useCallback(
    async (items: AgendaItem[], status: 'done' | 'skipped' | 'pending') => {
      const changes = items
        .map((item): Change => ({
          item,
          next: {
            status: status === 'skipped' && item.type === 'vet_appointment' ? 'cancelled' : status,
            late: item.late,
            snoozedUntil: null,
          },
          status,
        }))
        .filter(({ item, next }) => item.status !== next.status || (item.snoozedUntil ?? null) !== null);
      if (changes.length === 0) return true;
      const results = await run(changes);
      if (!results) return false;

      const { title, type } = changes[0].item;
      const count = changes.length;
      if (status === 'pending') {
        show({ text: t('restored', { count, title }) });
        return true;
      }
      const cancelled = status === 'skipped' && count === 1 && type === 'vet_appointment';
      const points = results.reduce((sum, { pointsAwarded }) => sum + Math.max(0, pointsAwarded || 0), 0);
      const text = t(cancelled ? 'cancelled' : status, { count, title });
      show({
        text: points > 0 ? `${text} ${t('points', { count: points })}` : text,
        undo: () => void revert(changes),
      });
      return true;
    },
    [run, revert, show, t],
  );

  const snooze = useCallback(
    async (item: AgendaItem, minutes: number) => {
      const until = new Date(Date.now() + minutes * 60_000).toISOString();
      const change: Change = {
        item,
        next: { status: 'pending', late: item.late, snoozedUntil: until },
        status: 'pending',
        snoozeMinutes: minutes,
      };
      const results = await run([change]);
      if (!results) return false;
      const at = formatTime(results[0]?.snoozedUntil ?? until, locale, timeZone ?? 'UTC');
      show({ text: t('snoozed', { title: item.title, time: at }), undo: () => void revert([change]) });
      return true;
    },
    [run, revert, show, locale, timeZone, t],
  );

  const announce = useCallback((text: string, error = false) => show({ text, error }), [show]);

  return { mark, snooze, feedback, announce, dismiss };
}
