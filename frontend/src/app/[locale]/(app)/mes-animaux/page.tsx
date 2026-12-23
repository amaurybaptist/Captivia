'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { usePathname, useRouter } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { byTime } from '@/lib/agenda';
import { watchPoints } from '@/lib/day';
import { isGuestUser } from '@/lib/guest';
import { whenPhotoRecovered } from '@/lib/pending-photo';
import { useDocumentTitle } from '@/lib/use-document-title';
import { dayInZone, deviceTimeZone, formatDay, shiftDay } from '@/lib/zoned-time';
import { Alert, Button, Modal, SectionHeader, Skeleton, SkeletonGroup } from '@/components/ui';
import { GuestEntry } from '@/components/guest/GuestEntry';
import { GuestSaveBanner } from '@/components/guest/GuestSaveBanner';
import { AddAnimalLockedSlot } from '@/components/guest/AddAnimalLockedSlot';
import { CareFeedback } from '@/components/care/CareFeedback';
import { DayNote } from '@/components/care/DayNote';
import { MissedCares } from '@/components/care/MissedCares';
import { ReachabilityNotice } from '@/components/care/ReachabilityNotice';
import { SitterBanner } from '@/components/care-share/SitterBanner';
import { useCareActions } from '@/components/care/useCareActions';
import { useCareDialogs, useSnoozeMinutes } from '@/components/care/useCareDialogs';
import DailyPetQuestion, { type PetForQuestion } from '@/components/quiz/DailyPetQuestion';
import AddAnimalFlow from './_components/AddAnimalFlow';
import { AnimalsPanel } from './_components/AnimalsPanel';
import ArchivedAnimals from './_components/ArchivedAnimals';
import { DailyTip } from './_components/DailyTip';
import { DayCard } from './_components/DayCard';
import { Upcoming } from './_components/Upcoming';
import { WatchList } from './_components/WatchList';
import { Welcome } from './_components/Welcome';
import { useTodayData } from './_components/useTodayData';

/** Jours montrés après aujourd'hui. */
const DAYS_AHEAD = 7;

function TodaySkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="grid gap-6">
      <Skeleton width="40%" height={40} />
      <div className="grid gap-6 md:grid-cols-12">
        <Skeleton shape="block" height={320} className="md:col-span-7" />
        <Skeleton shape="block" height={320} className="md:col-span-5" />
      </div>
    </SkeletonGroup>
  );
}

/**
 * « Aujourd'hui », l'écran que l'on ouvre chaque jour : les soins du jour à cocher d'abord, puis ce
 * qui a été oublié, ce qui mérite un geste et ce qui arrive ; à côté, la note du jour et les
 * animaux. Tous les animaux sont pris en compte. Sans animal : le parcours du premier.
 */
function TodayPageContent() {
  const t = useTranslations();
  useDocumentTitle(t('today.title'));
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user, token, isLoading: authLoading } = useAuth();
  const session = user ? token : null;
  const data = useTodayData(session, locale);
  const { animals, archived, agenda, overview, patch, reload, reloadCares } = data;

  const [addOpen, setAddOpen] = useState(false);
  const [addBusy, setAddBusy] = useState(false);
  // Le parcours du premier animal va jusqu'aux premiers soins, même une fois l'animal créé.
  const [onboarding, setOnboarding] = useState(false);
  const [preselected, setPreselected] = useState<{ id: number; name: string; label?: string } | null>(null);
  const [lockedOpen, setLockedOpen] = useState(false);

  const timeZone = agenda?.timeZone ?? overview?.timeZone ?? deviceTimeZone() ?? 'UTC';
  const today = agenda?.today ?? overview?.today ?? dayInZone(new Date(), timeZone);
  const guest = isGuestUser(user);
  const canAddAnimal = (!guest && user?.isPremium) || animals.length < 1;
  const several = animals.length > 1;
  /** Il ne reste que des carnets archivés, peut-être après un deuil : pas d'accueil de débutant. */
  const onlyArchived = animals.length === 0 && archived.length > 0 && !onboarding;

  const actions = useCareActions({ token: session, timeZone, patch, reload: reloadCares });
  const names = useMemo(() => animals.map(({ id, name }) => ({ id, name })), [animals]);
  const dialogs = useCareDialogs({ token: session, animals: names, today, timeZone, actions, reload: reloadCares });
  const snoozeMinutes = useSnoozeMinutes(session);

  // Arrivée depuis une fiche espèce (« Ajouter à mes animaux ») : espèce présélectionnée, puis
  // URL nettoyée pour qu'un rechargement ne rouvre pas le parcours.
  useEffect(() => {
    if (authLoading || !user || data.status !== 'ready') return;
    const addSpecies = searchParams.get('addSpecies');
    const speciesName = searchParams.get('speciesName');
    if (!addSpecies || !speciesName) return;
    const id = parseInt(addSpecies, 10);
    if (Number.isNaN(id)) return;
    router.replace(pathname, { scroll: false });
    // Limite atteinte : dite avant le formulaire, pas après l'avoir rempli.
    if (!canAddAnimal) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- ouverture pilotée par l'URL
      setLockedOpen(true);
      return;
    }
    setPreselected({ id, name: speciesName, label: searchParams.get('speciesLabel') ?? undefined });
    if (animals.length + archived.length > 0) setAddOpen(true);
  }, [searchParams, user, authLoading, data.status, animals.length, archived.length, canAddAnimal, pathname, router]);

  // App native : photo d'un nouvel animal reprise après un redémarrage, le formulaire l'attend.
  useEffect(() => {
    if (!user || data.status !== 'ready' || animals.length === 0) return;
    return whenPhotoRecovered(user.id, { kind: 'new-animal' }, () => setAddOpen(true));
  }, [user, data.status, animals.length]);

  const { announce } = actions;
  const onCreated = useCallback(
    (name: string) => {
      announce(t('care.saved.animal', { name }));
      reload();
    },
    [announce, reload, t],
  );
  const onRoutinesAdded = useCallback(
    (count: number) => {
      announce(t('today.routinesAdded', { count }));
      void reloadCares();
    },
    [announce, reloadCares, t],
  );
  const closeAdd = useCallback(() => {
    setAddOpen(false);
    setPreselected(null);
  }, []);
  const closeWelcome = useCallback(() => {
    setOnboarding(false);
    setPreselected(null);
    // Le parcours laisse la place à la journée : on y arrive par le haut, le focus sur les soins.
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0 });
      document.getElementById('day')?.focus({ preventScroll: true });
    });
  }, []);

  const view = useMemo(() => {
    const items = agenda?.items ?? [];
    const lastDay = shiftDay(today, DAYS_AHEAD);
    const ahead = items.filter(({ day }) => day > today && day <= lastDay);
    return {
      todayItems: items.filter(({ day }) => day === today),
      ahead,
      lastDay,
      next: [...ahead].filter(({ status }) => status === 'pending').sort((a, b) => a.day.localeCompare(b.day) || byTime(a, b))[0] ?? null,
      points: overview ? watchPoints(overview) : [],
    };
  }, [agenda, overview, today]);

  const header = (
    <SectionHeader
      title={t('today.title')}
      marginNote={formatDay(today, locale, { weekday: 'long', day: 'numeric', month: 'long' })}
      marginLabel={t('today.dateLabel')}
      actions={
        onlyArchived ? (
          <Button variant="secondary" onClick={() => setAddOpen(true)}>
            {t('animals.addAnimal')}
          </Button>
        ) : undefined
      }
    />
  );

  if (authLoading || !user || data.status === 'loading') {
    return (
      <div className="cv-container grid grid-cols-1 gap-6 py-6 sm:py-8">
        <TodaySkeleton label={t('today.loading')} />
      </div>
    );
  }

  if (data.status === 'error') {
    return (
      <div className="cv-container grid grid-cols-1 gap-6 py-6 sm:py-8">
        {header}
        <Alert
          severity="urgent"
          title={t('today.loadError')}
          action={
            <Button variant="secondary" size="sm" className="min-h-11" onClick={reload}>
              {t('common.retry')}
            </Button>
          }
        />
      </div>
    );
  }

  const row = { timeZone, actions, snoozeMinutes, onEdit: dialogs.edit, onVaccine: dialogs.vaccine };

  // Seulement les animaux dont la fiche est arrivée : le tirage ne change pas en cours de route.
  const pets: PetForQuestion[] = animals.every((animal, index) => index >= 6 || animal.speciesId in data.species)
    ? animals.flatMap((animal) => {
        const sheet = data.species[animal.speciesId];
        if (!sheet) return [];
        const { id, name, speciesId } = animal;
        // Sur certaines fiches, `canonicalName` porte le nom courant : le binôme est cherché ailleurs d'abord.
        const scientificName = sheet.profile?.scientificName || sheet.scientificName || sheet.canonicalName;
        return [{ id, name, speciesId, scientificName, class: sheet.class, category: sheet.profile?.category }];
      })
    : [];

  return (
    <div className="cv-container grid grid-cols-1 gap-6 py-6 sm:py-8">
      {header}

      {data.refreshFailed ? (
        <Alert
          severity="warning"
          title={t('animals.sectionErrors.refreshFailed')}
          action={
            <Button variant="secondary" size="sm" className="min-h-11" onClick={reload}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : null}

      {onlyArchived ? (
        <ArchivedAnimals animals={archived} />
      ) : (animals.length === 0 || onboarding) && token ? (
        <Welcome
          token={token}
          isGuest={guest}
          preselected={preselected}
          onCreated={(name) => {
            setOnboarding(true);
            onCreated(name);
          }}
          onRoutinesAdded={onRoutinesAdded}
          onClose={closeWelcome}
        />
      ) : (
        <div className="grid gap-6 md:grid-cols-12 md:items-start *:min-w-0">
          <div className="grid gap-6 *:min-w-0 md:col-span-7">
            {guest ? null : <SitterBanner token={session} />}
            <DayCard
              status={data.agendaStatus}
              items={view.todayItems}
              next={view.next}
              today={today}
              animals={animals}
              species={data.species}
              onAdd={() => dialogs.add()}
              onRetry={() => void reloadCares()}
              {...row}
            />
            <GuestSaveBanner animalName={animals[0]?.name} />
            <ReachabilityNotice token={session} />
            <MissedCares items={agenda?.missed ?? []} timeZone={timeZone} showAnimal={several} actions={actions} />
            <WatchList
              points={view.points}
              onAppointment={(animalId, reason) => dialogs.add({ kind: 'vet_appointment', animalId, reason })}
              onVaccine={dialogs.vaccine}
              onWeigh={dialogs.weigh}
            />
            {data.agendaStatus === 'ready' ? (
              <Upcoming items={view.ahead} animals={overview?.animals ?? []} today={today} lastDay={view.lastDay} showAnimal={several} {...row} />
            ) : null}
          </div>
          <div className="grid gap-6 *:min-w-0 md:col-span-5">
            {token ? <DayNote animals={names} token={token} today={today} /> : null}
            <AnimalsPanel
              animals={animals}
              species={data.species}
              overview={overview?.animals ?? null}
              items={agenda ? view.todayItems : null}
              today={today}
              timeZone={timeZone}
              onAdd={canAddAnimal ? () => setAddOpen(true) : undefined}
            />
            {!canAddAnimal ? <AddAnimalLockedSlot isGuest={guest} /> : null}
            {data.tipSpecies ? (
              <DailyTip
                speciesId={data.tipSpecies.id}
                species={data.species[data.tipSpecies.id]}
                health={data.tipSpecies.health}
                today={today}
                turn={new Set(animals.map(({ speciesId }) => speciesId)).size}
              />
            ) : null}
            <DailyPetQuestion key={user.id} pets={pets} owner={String(user.id)} />
          </div>
        </div>
      )}

      {dialogs.element}

      <Modal open={addOpen} onClose={closeAdd} size="lg" title={t('animals.addAnimal')} dismissible={!addBusy} closeOnOverlayClick={false}>
        {addOpen && token ? (
          <AddAnimalFlow
            token={token}
            isGuest={guest}
            preselected={preselected}
            onCreated={onCreated}
            onRoutinesAdded={onRoutinesAdded}
            onClose={closeAdd}
            onBusyChange={setAddBusy}
          />
        ) : null}
      </Modal>

      <Modal open={lockedOpen} onClose={() => setLockedOpen(false)} title={t('guest.lockedModalTitle')} size="md">
        {lockedOpen ? <AddAnimalLockedSlot isGuest={guest} /> : null}
      </Modal>

      <CareFeedback feedback={actions.feedback} onDismiss={actions.dismiss} />
    </div>
  );
}

// useSearchParams() exige une frontière Suspense (Next.js 16).
export default function TodayPage() {
  const { user, isLoading } = useAuth();
  // Sans session : « Essayer sans compte » ou connexion. Décidé hors de la frontière : dedans, la
  // page servie (en attente) ne correspondrait plus à ce que le navigateur affiche.
  if (!isLoading && !user) return <GuestEntry />;
  return (
    <Suspense fallback={null}>
      {/* Un autre compte repart d'un écran neuf : rien du précédent ne reste affiché. */}
      <TodayPageContent key={user?.id ?? 'none'} />
    </Suspense>
  );
}
