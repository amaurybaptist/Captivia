'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { agendaPeriodRange, filterItems, filterPeriodItems, type AgendaItem } from '@/lib/agenda';
import { isGuestUser } from '@/lib/guest';
import { DEFAULT_SNOOZE, loadReminderSettings } from '@/lib/reminder-settings';
import { dayInZone, deviceTimeZone, formatDay, formatTime, monthCells } from '@/lib/zoned-time';
import { GuestEntry } from '@/components/guest/GuestEntry';
import { GuestFeatureNote } from '@/components/guest/GuestFeatureNote';
import { Alert, Button, Card, EmptyState, SectionHeader, Skeleton, SkeletonGroup, buttonClasses, cx } from '@/components/ui';
import { CareFeedback } from '@/components/care/CareFeedback';
import { MissedCares } from '@/components/care/MissedCares';
import { ReachabilityNotice } from '@/components/care/ReachabilityNotice';
import { useAgenda } from '@/components/care/useAgenda';
import { useCareActions } from '@/components/care/useCareActions';
import { useCareDialogs, useSnoozeMinutes } from '@/components/care/useCareDialogs';
import { AgendaFilters } from './_components/AgendaFilters';
import { CalendarSubscription } from './_components/CalendarSubscription';
import { ListView } from './_components/ListView';
import { MonthView } from './_components/MonthView';
import { useAgendaParams, type AgendaTarget, type AgendaView } from './_components/useAgendaParams';

const VIEWS: AgendaView[] = ['liste', 'mois'];
const deviceDay = () => dayInZone(new Date(), deviceTimeZone() ?? 'UTC');

function AgendaSkeleton({ label }: { label: string }) {
  return (
    <div className="cv-container py-6 sm:py-8">
      <SkeletonGroup label={label} className="grid gap-6">
        <Skeleton width="40%" height={40} />
        <div className="grid gap-6 lg:grid-cols-12">
          <Skeleton shape="block" height={420} className="lg:col-span-8" />
          <Skeleton shape="block" height={260} className="lg:col-span-4" />
        </div>
      </SkeletonGroup>
    </div>
  );
}

/** Jour du soin visé, dans le fuseau du compte ; `null` si l'adresse ne le dit pas. */
const targetDay = ({ at }: AgendaTarget, timeZone: string) =>
  at && !Number.isNaN(Date.parse(at)) ? dayInZone(new Date(at), timeZone) : null;

const matches = (item: AgendaItem, target: AgendaTarget, timeZone: string) =>
  (target.eventId !== null && item.eventId === target.eventId) ||
  (target.sourceId !== null &&
    item.sourceId === target.sourceId &&
    (!target.type || item.type === target.type) &&
    // Une échéance sans heure (vaccin) n'a que son jour ; son rappel, lui, sonne à une heure.
    (!target.at || (item.allDay ? item.day === targetDay(target, timeZone) : Date.parse(item.date) === Date.parse(target.at))));

/**
 * L'agenda des soins, en liste ou par mois. L'adresse porte la vue, le jour et les filtres : un
 * lien ou un retour en arrière retrouve le même écran. On y coche, ajoute et modifie un soin.
 */
function AgendaContent() {
  const t = useTranslations('agenda');
  const tCare = useTranslations('care');
  const tGuest = useTranslations('guest');
  const locale = useLocale();
  const { user, token, isLoading: authLoading } = useAuth();
  const session = user ? token : null;
  const params = useAgendaParams();
  const { view, animalId, type, period, target, update, clearTarget } = params;

  const [animals, setAnimals] = useState<{ id: string; name: string }[] | null>(null);
  const [accountZone, setAccountZone] = useState<string | null>(null);
  // Une période part de l'instant où elle est choisie, pas du dernier rendu ; page restée ouverte la
  // nuit : elle repart du nouveau jour.
  const periodKey = `${period.unit}${period.value}`;
  const [openedOn, setOpenedOn] = useState(deviceDay);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setOpenedOn(deviceDay());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- nouvel instant à chaque période et chaque jour
  const now = useMemo(() => new Date(), [periodKey, openedOn]);
  const zone = accountZone ?? deviceTimeZone() ?? 'UTC';
  const day = params.day ?? dayInZone(now, zone);
  const month = day.slice(0, 7);

  const range = useMemo(() => {
    if (view === 'mois') {
      const cells = monthCells(month);
      return { from: cells[0], to: cells[cells.length - 1] };
    }
    return agendaPeriodRange(period, zone, now);
  }, [view, month, period, zone, now]);
  const query = useMemo(
    // En liste, le premier jour est laissé au serveur : aujourd'hui, dans le fuseau du compte.
    () => ({ ...(view === 'mois' ? { from: range.from } : {}), to: range.to, full: true }),
    [view, range],
  );
  const { agenda, status, refreshing, reload, patch } = useAgenda(session, query);
  const timeZone = agenda?.timeZone ?? zone;
  const today = agenda?.today ?? dayInZone(now, zone);
  useEffect(() => {
    if (agenda) setAccountZone(agenda.timeZone);
  }, [agenda]);

  const loadAnimals = useCallback(async () => {
    if (!session) return;
    try {
      const list = await api.getMyAnimals(session);
      setAnimals(
        (Array.isArray(list) ? list : []).map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, locale)),
      );
    } catch {
      setAnimals((previous) => previous ?? []);
    }
  }, [session, locale]);
  useEffect(() => {
    void loadAnimals();
  }, [loadAnimals]);

  const actions = useCareActions({ token: session, timeZone, patch, reload });
  const dialogs = useCareDialogs({ token: session, animals: animals ?? [], today, timeZone, actions, reload });
  const snoozeMinutes = useSnoozeMinutes(session);

  const inPeriod = useMemo(
    () => (view === 'mois' ? (agenda?.items ?? []) : filterPeriodItems(agenda?.items ?? [], range)),
    [agenda, view, range],
  );
  const items = useMemo(() => filterItems(inPeriod, { animalId, type }), [inPeriod, animalId, type]);
  const missed = useMemo(() => filterItems(agenda?.missed ?? [], { animalId, type }), [agenda, animalId, type]);

  // Notification ouverte : le soin est retrouvé, l'action demandée faite une fois, l'adresse nettoyée.
  const handled = useRef<string | null>(null);
  const { announce, mark, snooze } = actions;
  const { vaccine: openVaccine } = dialogs;
  useEffect(() => {
    if (!target || !agenda || status !== 'ready') return;
    const key = JSON.stringify(target);
    if (handled.current === key) return;
    const found = [...agenda.items, ...(agenda.missed ?? [])].find((item) => matches(item, target, agenda.timeZone));
    const at = targetDay(target, agenda.timeZone);
    if (!found && at && (at < agenda.from || at > agenda.to)) {
      // Rappel donné à l'avance (rendez-vous à J-7, vaccin à J-30) ou notification ancienne : le soin
      // est à un autre jour que ceux affichés. L'agenda s'y rend, puis conclut.
      if (view !== 'mois' || day !== at) update({ vue: 'mois', jour: at });
      return;
    }
    handled.current = key;
    clearTarget();
    if (!found) {
      announce(tCare('feedback.changed'), true);
      return;
    }
    const pending = found.status === 'pending';
    if (target.action === 'done' && pending && found.type === 'vaccination') openVaccine(found);
    else if (found.type === 'vet_appointment' || found.type === 'vaccination') {
      // Un rendez-vous à venir ne se coche pas depuis l'annonce de sa date.
    } else if (target.action === 'done' && pending) void mark([found], 'done');
    else if (target.action === 'snooze' && pending && session) {
      // Le délai réglé par la personne : la page vient de s'ouvrir, il n'est peut-être pas encore lu.
      void loadReminderSettings(session)
        .then((settings) => settings.snooze)
        .catch(() => DEFAULT_SNOOZE)
        .then((minutes) => snooze(found, minutes));
    }
    requestAnimationFrame(() => {
      const row = document.querySelector<HTMLElement>(`[data-care="${CSS.escape(found.id)}"]`);
      row?.scrollIntoView({ block: 'center' });
      row?.querySelector<HTMLElement>('input, button')?.focus({ preventScroll: true });
    });
  }, [target, agenda, status, view, day, update, clearTarget, announce, mark, snooze, openVaccine, session, tCare]);

  if (authLoading || !user || !token) return <AgendaSkeleton label={t('loading')} />;

  const filtered = animalId !== '' || type !== '';
  const several = (animals?.length ?? 0) > 1 && animalId === '';
  const noAnimal = animals !== null && animals.length === 0;
  const row = { timeZone, actions, snoozeMinutes, showAnimal: several, onEdit: dialogs.edit, onVaccine: dialogs.vaccine };
  const short = { day: 'numeric', month: 'short', year: 'numeric' } as const;
  const hours = 'window' in range ? range.window : undefined;
  const rangeLabel =
    view === 'mois'
      ? undefined
      : hours
        ? `${formatTime(new Date(hours.start), locale, timeZone)} → ${formatDay(range.to, locale, { day: 'numeric', month: 'short' })} ${formatTime(new Date(hours.end), locale, timeZone)}`
        : range.from === range.to
          ? formatDay(range.from, locale, short)
          : `${formatDay(range.from, locale, { day: 'numeric', month: 'short' })} → ${formatDay(range.to, locale, short)}`;
  const add = (from?: string) => dialogs.add({ animalId: animalId || undefined, day: from });

  return (
    <div className="cv-container grid gap-6 py-6 sm:py-8">
      <SectionHeader
        title={t('title')}
        marginNote={rangeLabel}
        marginLabel={t('rangeShown')}
        actions={
          noAnimal ? undefined : (
            <Button onClick={() => add(view === 'mois' && day >= today ? day : undefined)}>
              <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
              {tCare('add')}
            </Button>
          )
        }
      />

      {noAnimal ? (
        <EmptyState
          size="page"
          headingLevel={2}
          title={t('noAnimalTitle')}
          benefit={t('noAnimalText')}
          action={
            <Link href="/mes-animaux" className={buttonClasses()}>
              {t('noAnimalAction')}
            </Link>
          }
        />
      ) : (
        <>
          <ReachabilityNotice token={session} />
          <div className="grid gap-4 *:min-w-0">
            <div role="group" aria-label={t('viewLabel')} className="flex w-full rounded-control border border-line-field bg-surface p-0.5 sm:max-w-xs">
              {VIEWS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={view === option}
                  onClick={() => update(option === 'mois' ? { vue: 'mois' } : { vue: null, jour: null })}
                  className={cx(
                    'min-h-11 min-w-0 flex-1 rounded-[4px] px-3 text-ui font-medium transition-colors',
                    view === option ? 'bg-accent text-on-accent' : 'text-ink hover:bg-sunken',
                  )}
                >
                  {t(option === 'mois' ? 'viewMonth' : 'viewList')}
                </button>
              ))}
            </div>
            <AgendaFilters params={params} animals={animals ?? []} />
          </div>
          <p className="sr-only" role="status" aria-live="polite">
            {agenda && !refreshing ? t('count', { count: items.length }) : ''}
          </p>

          {agenda?.truncated && status !== 'error' ? <Alert severity="warning" title={t('truncated')} /> : null}
          {status === 'error' ? (
            <Alert
              severity="urgent"
              title={t('error')}
              action={
                <Button variant="secondary" size="sm" className="min-h-11" onClick={() => void reload()}>
                  {t('retry')}
                </Button>
              }
            />
          ) : view === 'mois' ? (
            <MonthView
              items={items}
              loading={refreshing}
              day={day}
              today={today}
              onDay={(next) => update({ jour: next })}
              onAdd={(from) => add(from)}
              {...row}
            />
          ) : (
            <div className="grid items-start gap-6 *:min-w-0 lg:grid-cols-12">
              <div className="grid gap-6 *:min-w-0 lg:col-span-8" aria-busy={refreshing}>
                <MissedCares items={missed} timeZone={timeZone} showAnimal={several} actions={actions} />
                {!agenda ? (
                  <Card>
                    <SkeletonGroup label={t('loading')} className="grid gap-5">
                      {[0, 1, 2, 3].map((i) => (
                        <div key={i} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-4">
                          <Skeleton height={28} />
                          <Skeleton width={`${72 - i * 10}%`} height={28} />
                        </div>
                      ))}
                    </SkeletonGroup>
                  </Card>
                ) : items.length > 0 ? (
                  <ListView title={t(`period.timeline.${period.unit}`, { count: period.value })} items={items} today={today} {...row} />
                ) : (
                  <Card>
                    {filtered && inPeriod.length > 0 ? (
                      <EmptyState
                        title={t('noMatch')}
                        benefit={t('noMatchBenefit')}
                        action={
                          <Button variant="secondary" onClick={() => update({ animal: null, type: null })}>
                            {t('resetFilters')}
                          </Button>
                        }
                      />
                    ) : (
                      <EmptyState
                        title={t('emptyTitle')}
                        benefit={t('emptyHint')}
                        action={
                          <Button variant="secondary" onClick={() => add()}>
                            {tCare('add')}
                          </Button>
                        }
                      />
                    )}
                  </Card>
                )}
              </div>
              <aside className="grid gap-6 *:min-w-0 lg:col-span-4">
                {/* Abonnement d'un calendrier externe, réservé aux comptes : expliqué à l'invité. */}
                {isGuestUser(user) ? (
                  <GuestFeatureNote>{tGuest('calendarNote')}</GuestFeatureNote>
                ) : (
                  <CalendarSubscription token={token} userId={user.id} />
                )}
              </aside>
            </div>
          )}
        </>
      )}

      {dialogs.element}
      <CareFeedback feedback={actions.feedback} onDismiss={actions.dismiss} />
    </div>
  );
}

// useSearchParams() exige une frontière Suspense (Next.js 16).
export default function AgendaPage() {
  const t = useTranslations('agenda');
  const { user, isLoading } = useAuth();
  // Sans session : « Essayer sans compte » ou connexion. Décidé hors de la frontière : dedans, la
  // page servie (en attente) ne correspondrait plus à ce que le navigateur affiche.
  if (!isLoading && !user) return <GuestEntry />;
  return (
    <Suspense fallback={<AgendaSkeleton label={t('loading')} />}>
      {/* Un autre compte repart d'un écran neuf : rien du précédent ne reste affiché. */}
      <AgendaContent key={user?.id ?? 'none'} />
    </Suspense>
  );
}
