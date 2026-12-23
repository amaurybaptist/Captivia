'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { AgendaItem, AgendaResponse } from '@/lib/agenda';
import { canDismissReminder, type WatchedAnimal } from '@/lib/day';
import { DEFAULT_SNOOZE, loadReminderSettings } from '@/lib/reminder-settings';
import { formatDay, formatTime, shiftDay } from '@/lib/zoned-time';
import { CareFormDialog, type CareFormRequest, type SavedCare } from './CareFormDialog';
import { VaccineDialog } from './VaccineDialog';
import { WeighDialog } from './WeighDialog';
import type { CareActions } from './useCareActions';

interface Options {
  token: string | null;
  animals: { id: string; name: string }[];
  today: string;
  timeZone: string;
  actions: CareActions;
  /** Relit les soins après un ajout ou une modification. */
  reload: () => Promise<AgendaResponse | null>;
}

type Open =
  | { kind: 'form'; request: CareFormRequest }
  | { kind: 'vaccine'; item: AgendaItem }
  | { kind: 'weigh'; animals: WatchedAnimal[] };

/** Fenêtres communes à « Aujourd'hui » et à l'agenda, et la phrase qui confirme ce qui est fait. */
export function useCareDialogs({ token, animals, today, timeZone, actions, reload }: Options) {
  const t = useTranslations('care');
  const locale = useLocale();
  const [open, setOpen] = useState<Open | null>(null);
  const { announce, mark } = actions;
  const close = useCallback(() => setOpen(null), []);

  const when = useCallback(
    (day: string, time: string | null) => {
      const name =
        day === today
          ? t('saved.today')
          : day === shiftDay(today, 1)
            ? t('saved.tomorrow')
            : formatDay(day, locale, { weekday: 'long', day: 'numeric', month: 'long' });
      return time ? t('saved.dayTime', { day: name, time }) : name;
    },
    [locale, today, t],
  );

  const onSaved = useCallback(
    async (saved: SavedCare) => {
      setOpen(null);
      const title = saved.title || t('saved.untitled');
      if (saved.action === 'deleted') {
        await reload();
        announce(t('saved.deleted', { title }));
        return;
      }
      const agenda = await reload();
      // Le prochain passage se lit dans l'agenda : c'est lui que les rappels suivent.
      const next = agenda?.items.find(({ sourceId, status }) => sourceId === saved.id && status === 'pending');
      const day = next?.day ?? saved.day;
      if (!day) {
        announce(t(`saved.${saved.action}`, { title }));
        return;
      }
      const at = next ? (next.allDay ? null : next.date) : (saved.at ?? null);
      announce(t(`saved.${saved.action}Next`, { title: next?.title || title, when: when(day, at ? formatTime(at, locale, timeZone) : null) }));
    },
    [announce, locale, reload, t, timeZone, when],
  );

  const onVaccineSaved = useCallback(
    async (item: AgendaItem) => {
      setOpen(null);
      await reload();
      announce(t('saved.vaccine', { title: item.title, name: item.animalName ?? '' }));
    },
    [announce, reload, t],
  );

  let element: ReactNode = null;
  if (open && token) {
    if (open.kind === 'form') {
      element = (
        <CareFormDialog
          request={open.request}
          token={token}
          animals={animals}
          today={today}
          timeZone={timeZone}
          onClose={close}
          onSaved={(saved) => void onSaved(saved)}
        />
      );
    } else if (open.kind === 'vaccine') {
      const { item } = open;
      element = (
        <VaccineDialog
          item={item}
          token={token}
          today={today}
          onClose={close}
          onSaved={() => void onVaccineSaved(item)}
          onDismissReminder={
            canDismissReminder(item, today)
              ? () => {
                  setOpen(null);
                  void mark([item], 'done');
                }
              : undefined
          }
        />
      );
    } else {
      element = (
        <WeighDialog
          targets={open.animals}
          token={token}
          today={today}
          onClose={close}
          onSaved={(name, weight) => {
            setOpen(null);
            void reload();
            announce(t('saved.weight', { name, weight }));
          }}
        />
      );
    }
  }

  return {
    element,
    add: useCallback((request: CareFormRequest = {}) => setOpen({ kind: 'form', request }), []),
    edit: useCallback((item: AgendaItem) => setOpen({ kind: 'form', request: { item } }), []),
    vaccine: useCallback((item: AgendaItem) => setOpen({ kind: 'vaccine', item }), []),
    weigh: useCallback((list: WatchedAnimal[]) => setOpen({ kind: 'weigh', animals: list }), []),
  };
}

/** Délai de « Reporter » choisi dans les réglages. */
export function useSnoozeMinutes(token: string | null): number {
  const [minutes, setMinutes] = useState(DEFAULT_SNOOZE);
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    loadReminderSettings(token)
      .then(({ snooze }) => {
        if (!cancelled) setMinutes(snooze);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [token]);
  return minutes;
}
