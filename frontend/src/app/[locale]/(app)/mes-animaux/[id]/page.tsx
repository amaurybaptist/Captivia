'use client';

import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  BookOpen,
  Stethoscope,
  RefreshCw,
  Heart,
  HeartHandshake,
  Camera,
  CalendarPlus,
  Ellipsis,
  FileText,
  House,
  ImageOff,
  Megaphone,
  NotebookPen,
  Pencil,
  Pill,
  Plus,
  Repeat,
  Scale,
  Syringe,
  Trash2,
} from 'lucide-react';
import { requestLostNotice } from '@/components/animal-share/useNoticeAnchor';
import { DangersLink } from '@/components/dangers/DangersLink';
import AnimalExpensesLink from '@/components/expenses/AnimalExpensesLink';
import { GuestFeatureNote } from '@/components/guest/GuestFeatureNote';
import HabitatReadingsCard from '@/components/habitat/readings/HabitatReadingsCard';
import {
  Alert,
  Button,
  Card,
  CareTimeline,
  EmptyState,
  PlaceScene,
  Skeleton,
  SkeletonGroup,
  SkeletonText,
  Tip,
  Toast,
  buttonClasses,
  cx,
  silhouetteKindOf,
} from '@/components/ui';
import { MedicalFilters, filterMedicalHistory, EMPTY_MEDICAL_FILTERS, type MedicalHistoryFilters } from '@/components/vaccination-visit/MedicalFilters';
import { OwnerVisit } from '@/components/vaccination-visit/OwnerVisit';
import { usePhotoPicker } from '@/components/usePhotoPicker';
import { useAuth } from '@/contexts/AuthContext';
import { Link, useRouter } from '@/i18n/navigation';
import { breedingEventKey } from '@/lib/breeding';
import { dangerGroupOf } from '@/lib/dangers/groups';
import { ApiError, api } from '@/lib/api';
import { formatDay } from '@/lib/dates';
import { setFlash } from '@/lib/flash';
import { ANIMAL_LIMIT_CODE, isGuestUser } from '@/lib/guest';
import { guidePath } from '@/lib/guides';
import { studioSpeciesId } from '@/lib/habitat/studio/match';
import AnimalPhoto from '@/components/ui/AnimalPhoto';
import { compressImageToDataUrl, isImageTooLargeError, isUnsupportedImageError } from '@/lib/image';
import { animalCarnetPath, speciesPath } from '@/lib/platform';
import { loginHref } from '@/lib/return-path';
import { animalClassOf } from '@/lib/animal-class';
import { placeOf } from '@/lib/place';
import { sameName } from '@/lib/species';
import { animalAlerts, commonName, formatRelativeDays, lastWeighing, latinName, sheetTimeline, speciesTip, type AnimalAlert } from '@/lib/today';
import { useDocumentTitle } from '@/lib/use-document-title';
import { formatWeight, saveWeightUnit, weightUnitOf, type WeightUnit } from '@/lib/weight';
import ActionMenu, { type MenuAction } from './_components/ActionMenu';
import type { EditStart } from './_components/EditAnimalModal';
import { useToday } from '../_components/useToday';
import FamilySection from './_components/FamilySection';
import IdentitySection from './_components/IdentitySection';
import SectionSkeleton from './_components/SectionSkeleton';
import SheetSummary from './_components/SheetSummary';
import { ConfirmDelete, SectionError } from './_components/parts';
import { sectionErrorKey } from './_components/sectionErrors';
import { useAnimalSheet } from './_components/useAnimalSheet';
import type { Notify } from './_components/useRecordForm';
import { currentBoosters } from '@/lib/carnet';
import { knownItems } from './_components/useRecords';

// W4-07 — chaque section (et sa/ses modale(s)) est un chunk séparé, chargé à la demande.
// L'état des formulaires vit dans ces composants ; la page ne garde que les données partagées.
const SpeciesInfoTabs = dynamic(() => import('./_components/SpeciesInfoTabs'), { loading: () => <SectionSkeleton className="h-48" /> });
const HealthRecordsSection = dynamic(() => import('./_components/HealthRecordsSection'), { loading: () => <SectionSkeleton /> });
const ShareQrSection = dynamic(() => import('./_components/ShareQrSection'), { loading: () => <SectionSkeleton /> });
const RoutinesSection = dynamic(() => import('./_components/RoutinesSection'), { loading: () => <SectionSkeleton /> });
const MedicationsSection = dynamic(() => import('./_components/MedicationsSection'), { loading: () => <SectionSkeleton /> });
const VetAppointmentsSection = dynamic(() => import('./_components/VetAppointmentsSection'), { loading: () => <SectionSkeleton /> });
const MeasurementsSection = dynamic(() => import('./_components/MeasurementsSection'), { loading: () => <SectionSkeleton /> });
const VaccinationsSection = dynamic(() => import('./_components/VaccinationsSection'), { loading: () => <SectionSkeleton /> });
const BreedingSection = dynamic(() => import('./_components/BreedingSection'), { loading: () => <SectionSkeleton /> });
const CarnetExportSection = dynamic(() => import('./_components/CarnetExportSection'), { loading: () => <SectionSkeleton className="h-24" /> });
// Fenêtres : montées (donc téléchargées) uniquement à l'ouverture.
const EditAnimalModal = dynamic(() => import('./_components/EditAnimalModal'));
const ArchiveDialog = dynamic(() => import('./_components/ArchiveDialog'));
const DeleteAnimalDialog = dynamic(() => import('./_components/DeleteAnimalDialog'));

/** Rubriques dont le formulaire s'ouvre depuis le menu « Ajouter ». */
type Creatable = 'treatment' | 'vaccine' | 'weighing' | 'appointment' | 'note' | 'breeding';
type HealthTab = 'health' | 'vaccines' | 'medical';
const tabForSection = (id: string): HealthTab => id === 'vaccins' ? 'vaccines' : ['traitements', 'rendez-vous', 'sante', 'historique-medical'].includes(id) ? 'medical' : 'health';
type Dialog = { kind: 'edit'; start: EditStart } | { kind: 'archive' } | { kind: 'delete' } | { kind: 'photo' };

/** Au-delà, le nom se compose plus petit sur téléphone : les allergies restent visibles sans défiler. */
const LONG_NAME = 28;

export default function AnimalDetailPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const t = useTranslations();
  const router = useRouter();
  const { user, token, isLoading: authLoading } = useAuth();
  const [route, setRoute] = useState<{ locale: string; id: string } | null>(null);
  const now = useToday();
  const premium = !!user?.isPremium;
  const sheet = useAnimalSheet(route?.id ?? null, route?.locale ?? null, { userId: user?.id ?? null, token });

  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  const notify = useCallback<Notify>((message, type = 'info') => setToast({ message, type }), []);
  const notifyInfo = useCallback((message: string) => notify(message), [notify]);
  const notifyError = useCallback((message: string) => notify(message, 'error'), [notify]);
  const closeToast = useCallback(() => setToast(null), []);

  const [dialog, setDialog] = useState<Dialog | null>(null);
  const closeDialog = () => setDialog(null);
  const [healthTab, setHealthTab] = useState<HealthTab>('health');
  const [medicalFilters, setMedicalFilters] = useState<{ animalId: string; values: MedicalHistoryFilters } | null>(null);
  const [refreshingHealth, setRefreshingHealth] = useState(false);
  useEffect(() => {
    const readHash = () => {
      const id = window.location.hash.slice(1);
      if (id) setHealthTab(tabForSection(id));
    };
    readHash();
    window.addEventListener('hashchange', readHash);
    return () => window.removeEventListener('hashchange', readHash);
  }, [route?.id]);
  const [requests, setRequests] = useState<Partial<Record<Creatable, number>>>({});
  const request = (kind: Creatable) => {
    setHealthTab(kind === 'vaccine' ? 'vaccines' : ['treatment', 'appointment', 'note'].includes(kind) ? 'medical' : 'health');
    setRequests((previous) => ({ ...previous, [kind]: (previous[kind] ?? 0) + 1 }));
  };
  const [renewName, setRenewName] = useState<string | null>(null);
  const requestVaccine = (name: string | null) => {
    setRenewName(name);
    request('vaccine');
  };
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [reactivating, setReactivating] = useState(false);
  const [limitReached, setLimitReached] = useState(false);
  const [chosenUnit, setChosenUnit] = useState<{ animalId: string; unit: WeightUnit } | null>(null);

  useEffect(() => {
    void params.then(setRoute);
  }, [params]);

  useEffect(() => {
    if (!authLoading && !user) router.push(loginHref());
  }, [user, authLoading, router]);

  const { animal, reloadAnimal } = sheet;
  const refreshHealth = async () => {
    setRefreshingHealth(true);
    try {
      await Promise.all([sheet.vaccinations.reload(), sheet.measurements.reload(), sheet.medications.reload(), sheet.appointments.reload(), sheet.healthRecords.reload(), reloadAnimal()]);
    } finally { setRefreshingHealth(false); }
  };
  const reloadVaccinations = sheet.vaccinations.reload;
  const reloadMeasurements = sheet.measurements.reload;
  const reloadMedications = sheet.medications.reload;
  const reloadAppointments = sheet.appointments.reload;
  const reloadHealthRecords = sheet.healthRecords.reload;
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') void Promise.all([reloadVaccinations(), reloadMeasurements(), reloadMedications(), reloadAppointments(), reloadHealthRecords()]);
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => { document.removeEventListener('visibilitychange', refresh); window.removeEventListener('focus', refresh); };
  }, [reloadVaccinations, reloadMeasurements, reloadMedications, reloadAppointments, reloadHealthRecords]);
  const failure = sheet.status === 'missing' ? 'animals.notFound' : sheet.status === 'error' ? 'animals.errorLoadingAnimal' : null;
  useDocumentTitle(animal?.name ?? (failure ? t(failure) : null));

  const savePhotos = async (photos: string[], done: string) => {
    if (!animal || !token) return false;
    setPhotoBusy(true);
    try {
      await api.updateAnimal(animal.id, { photos }, token);
      notify(done, 'success');
      await reloadAnimal();
      return true;
    } catch (err) {
      console.error('Error updating animal photo:', err);
      return false;
    } finally {
      setPhotoBusy(false);
    }
  };
  const handlePhotoFile = async (file: Blob) => {
    let dataUrl: string;
    try {
      // W4-07 : réduction sur l'appareil (600 px max, ~100 Ko, WebP ou JPEG), refus > 30 Mo
      dataUrl = await compressImageToDataUrl(file);
    } catch (err) {
      notifyError(t(isImageTooLargeError(err) ? 'animals.photoTooLarge' : isUnsupportedImageError(err) ? 'animals.photoUnsupported' : 'animals.photoUpdateError'));
      return;
    }
    if (!(await savePhotos([dataUrl], t('animals.photo.updated')))) notifyError(t('animals.photoUpdateError'));
  };
  // Web : sélecteur de fichier ; app native : appareil photo ou galerie (W6-05).
  const { inputRef: photoInputRef, open: openPhotoPicker, onChange: onPhotoInputChange } = usePhotoPicker({ onFile: handlePhotoFile, onError: notifyError, target: animal ? { kind: 'animal', id: animal.id } : undefined });

  if (authLoading || !route || (sheet.status === 'loading' && !animal)) {
    return (
      <div className="cv-container py-6 sm:py-8">
        <SkeletonGroup label={t('animals.sheet.loading')} className="grid gap-6">
          <Skeleton width={180} />
          <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-4 md:grid-cols-[11rem_minmax(0,1fr)] md:gap-6">
            <Skeleton shape="block" className="aspect-square h-auto w-full" />
            <div className="grid content-start gap-3">
              <Skeleton width="45%" height={36} />
              <Skeleton width="60%" height={22} />
            </div>
          </div>
          <Skeleton shape="block" height={140} />
          <div className="grid gap-6 lg:grid-cols-12">
            <Skeleton shape="block" height={280} className="lg:col-span-7" />
            <Skeleton shape="block" height={280} className="lg:col-span-5" />
          </div>
        </SkeletonGroup>
      </div>
    );
  }

  if (!animal) {
    const missing = sheet.status === 'missing';
    return (
      <div className="cv-container grid gap-6 py-6 sm:py-8">
        <EmptyState
          size="page"
          headingLevel={1}
          title={t(missing ? 'animals.notFound' : 'animals.errorLoadingAnimal')}
          benefit={t(missing ? 'animals.sheet.errorBenefit' : 'animals.sheet.retryBenefit')}
          action={
            <div className="flex flex-wrap justify-center gap-3">
              {missing ? null : <Button onClick={() => void reloadAnimal()}>{t('common.retry')}</Button>}
              <Link href="/mes-animaux" className={buttonClasses({ variant: 'secondary' })}>
                {t('animals.sheet.back')}
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  const { locale } = route;
  const { medications, appointments, healthRecords, measurements, vaccinations, breeding, routines, offspring, species: info } = sheet;
  const species = info.species;
  const latin = latinName(species);
  const common = commonName(species, locale);
  const place = placeOf(silhouetteKindOf(species?.group, species?.class, species?.profile?.category));
  const kind = animalClassOf(species?.class, species?.profile?.category);
  const archived = !!animal.archivedAt;
  const reason = animal.archiveReason ?? 'other';
  const unit = chosenUnit?.animalId === animal.id ? chosenUnit.unit : weightUnitOf(animal.id, lastWeighing(measurements.items)?.weightKg, kind);
  const changeUnit = (next: WeightUnit) => {
    saveWeightUnit(animal.id, next);
    setChosenUnit({ animalId: animal.id, unit: next });
  };
  const habitatId = studioSpeciesId(latin);
  const tip = speciesTip(species, info.health, locale);
  const sex = animal.sex === 'male' || animal.sex === 'female' ? t(`animals.${animal.sex}`) : undefined;

  // Ce qui demande quelque chose ; un traitement qui suit son cours est déjà dans le résumé.
  const alerts = archived
    ? []
    : animalAlerts(
        { animal, vaccinations: knownItems(vaccinations), medications: null, measurements: knownItems(measurements) },
        now,
      ).filter((alert) => alert.level !== 'info');
  // Archivé, le temps du carnet s'arrête ce jour-là : une fin prévue plus tard n'a pas eu lieu.
  const timeline = sheetTimeline(
    {
      vetAppointments: appointments.items,
      vaccinations: vaccinations.items,
      measurements: measurements.items,
      healthRecords: healthRecords.items,
      medications: medications.items,
      breeding: breeding.items,
    },
    animal.archivedAt ? new Date(animal.archivedAt) : now,
    (kg) => formatWeight(kg, locale, false, unit),
    (type) => t(breedingEventKey(type, kind)),
    healthTab === 'medical',
    (cm) => new Intl.NumberFormat(locale, { style: 'unit', unit: 'centimeter', maximumFractionDigits: 1 }).format(cm),
  ).filter((entry) => !archived || entry.status === 'done');
  const activeFilters = premium && medicalFilters?.animalId === animal.id ? medicalFilters.values : EMPTY_MEDICAL_FILTERS;
  const visibleTimeline = healthTab === 'medical' && premium ? filterMedicalHistory(timeline, activeFilters) : timeline;
  const timelineSources = [appointments, vaccinations, measurements, healthRecords, medications, breeding];
  const timelineLoading = timeline.length === 0 && timelineSources.some((records) => records.status === 'loading');

  const alertText = (alert: AnimalAlert) => {
    const values = {
      name: alert.animalName,
      subject: alert.subject ?? '',
      when: alert.days !== undefined ? formatRelativeDays(alert.days, locale) : '',
      date: formatDay(alert.date, locale, { day: 'numeric', month: 'long' }) ?? '',
    };
    return { title: t(`today.alerts.${alert.kind}.title`, values), body: t(`today.alerts.${alert.kind}.body`, values) };
  };

  const editFrom = (start: EditStart) => setDialog({ kind: 'edit', start });

  const reactivate = async () => {
    if (!token) return;
    setReactivating(true);
    setLimitReached(false);
    try {
      await api.unarchiveAnimal(animal.id, token);
      notify(t('animals.archive.reactivated', { name: animal.name }), 'success');
      await reloadAnimal();
    } catch (err) {
      if (err instanceof ApiError && err.code === ANIMAL_LIMIT_CODE) {
        setLimitReached(true);
        return;
      }
      console.error('Error reactivating animal:', err);
      notifyError(t(sectionErrorKey(err, 'animals.archive.reactivateFailed')));
    } finally {
      setReactivating(false);
    }
  };

  const showRoutines = () => {
    setHealthTab('health');
    requestAnimationFrame(() => {
      const section = document.getElementById('soins');
      section?.scrollIntoView({ block: 'start' });
      section?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    });
  };

  const addActions: MenuAction[] = [
    { key: 'care', label: t('animals.sheet.add.care'), icon: Repeat, onSelect: showRoutines },
    { key: 'weighing', label: t('animals.sheet.add.weighing'), icon: Scale, onSelect: () => request('weighing') },
    { key: 'treatment', label: t('animals.sheet.add.treatment'), icon: Pill, onSelect: () => request('treatment') },
    { key: 'vaccine', label: t('animals.sheet.add.vaccine'), icon: Syringe, onSelect: () => requestVaccine(null) },
    { key: 'appointment', label: t('animals.sheet.add.appointment'), icon: CalendarPlus, onSelect: () => request('appointment') },
    { key: 'note', label: t('animals.sheet.add.note'), icon: NotebookPen, onSelect: () => request('note') },
    ...(premium && breeding.status !== 'locked'
      ? [{ key: 'breeding', label: t('animals.sheet.add.breeding'), icon: Heart, onSelect: () => request('breeding') }]
      : []),
  ];
  const moreActions: MenuAction[] = [
    { key: 'edit', label: t('animals.editAnimal'), icon: Pencil, onSelect: () => editFrom('essentials') },
    { key: 'photo', label: t(animal.photos?.[0] ? 'animals.changePhoto' : 'animals.photo.add'), icon: Camera, onSelect: () => void openPhotoPicker() },
    ...(animal.photos?.[0]
      ? [
          {
            key: 'photo-remove',
            label: t('animals.photo.remove'),
            icon: ImageOff,
            onSelect: () => {
              setPhotoError('');
              setDialog({ kind: 'photo' });
            },
          },
        ]
      : []),
    ...(habitatId && !archived ? [{ key: 'habitat', label: t('common.designHabitat'), icon: House, href: `/habitat?animal=${encodeURIComponent(animal.id)}` }] : []),
    // Une personne inquiète n'a pas à chercher la carte, tout en bas de la fiche.
    ...(archived ? [] : [{ key: 'sitter', label: t('careShare.entry'), icon: HeartHandshake, href: '/mes-animaux/garde' }]),
    ...(archived || isGuestUser(user) ? [] : [{ key: 'lost', label: t('lostNotice.report'), icon: Megaphone, onSelect: requestLostNotice }]),
    ...(archived ? [{ key: 'archive-reason', label: t('animals.archive.changeReason'), icon: Archive, onSelect: () => setDialog({ kind: 'archive' }) }] : []),
    archived
      ? { key: 'reactivate', label: t('animals.archive.reactivate'), icon: ArchiveRestore, onSelect: () => void reactivate() }
      : { key: 'archive', label: t('animals.archive.action'), icon: Archive, onSelect: () => setDialog({ kind: 'archive' }) },
    { key: 'delete', label: t('animals.deleteAnimal'), icon: Trash2, tone: 'danger', onSelect: () => setDialog({ kind: 'delete' }) },
  ];

  /** Barre du téléphone : l'en-tête n'y montre que le nom latin, la fiche de l'espèce passe par le menu. */
  const speciesAction: MenuAction = { key: 'species', label: t('animals.sheet.speciesGuide'), icon: BookOpen, href: speciesPath(animal.speciesId) };

  /** Rubriques du sommaire, dans l'ordre ; archivé, celles qui n'ont rien à montrer disparaissent. */
  const has = (records: { items: unknown[]; status: string }) => !archived || records.items.length > 0 || records.status === 'error';
  const guest = isGuestUser(user);
  const family = !archived || !!animal.father || !!animal.mother || !!animal.groupName || offspring.items.length > 0;
  const sections: Array<{ id: string; label: string; count?: number }> = [
    ...(archived ? [] : [{ id: 'soins', label: t('routines.title'), count: routines.items.length }]),
    ...(has(medications) ? [{ id: 'traitements', label: t('animals.medications.title'), count: medications.items.length }] : []),
    ...(has(measurements) ? [{ id: 'mesures', label: t('animals.measurements.title'), count: measurements.items.length }] : []),
    ...(has(vaccinations) ? [{ id: 'vaccins', label: t('animals.vaccinations.title'), count: vaccinations.items.length }] : []),
    ...(has(appointments) ? [{ id: 'rendez-vous', label: t('animals.sheet.visitsTitle'), count: appointments.items.length }] : []),
    ...(has(healthRecords) ? [{ id: 'sante', label: t('animals.sheet.healthTitle'), count: healthRecords.items.length }] : []),
    ...((premium && has(breeding)) || breeding.items.length > 0 ? [{ id: 'reproduction', label: t('animals.breeding.title'), count: breeding.items.length }] : []),
    { id: 'identite', label: t('animals.identity.title') },
    ...(family ? [{ id: 'famille', label: t('animals.family.title'), count: offspring.items.length }] : []),
    ...(archived || guest ? [] : [{ id: 'partage', label: t('publicLink.title') }]),
  ];

  const shared = { animal, token, now, notify, readOnly: archived };

  return (
    <div className="cv-container grid grid-cols-1 gap-5 py-5 pb-36 sm:gap-6 sm:py-8 sm:pb-36 lg:pb-8">
      {/* L'animal d'abord : sa photo, ou l'endroit où il vit ; dessous, son nom et l'essentiel. */}
      <header data-place={place} className="cv-bleed -mt-5 overflow-hidden rounded-card bg-tint sm:mt-0 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className={cx('relative lg:order-2', archived && reason === 'deceased' && 'grayscale')}>
          {animal.photos?.[0] ? (
            <AnimalPhoto
              animalId={animal.id}
              editableCover={!archived}
              src={animal.photos[0]}
              alt={t('today.photoAlt', { name: animal.name })}
              openLabel={t('animals.photo.viewFull', { name: animal.name })}
              unavailableLabel={t('animals.photo.unavailable')}
              className="aspect-square sm:aspect-[4/3] lg:absolute lg:inset-0 lg:aspect-auto"
              fallback={<PlaceScene place={place} className="size-full" />}
              priority
            />
          ) : <PlaceScene place={place} className="aspect-[4/3] sm:aspect-[2/1] lg:absolute lg:inset-0 lg:aspect-auto" />}
          <input ref={photoInputRef} type="file" accept="image/*" className="hidden" tabIndex={-1} aria-hidden onChange={onPhotoInputChange} />
          {photoBusy ? (
            <p role="status" className="absolute bottom-3 left-3 m-0 rounded-control bg-surface px-3 py-1.5 text-ui text-ink">
              {t('animals.photo.saving')}
            </p>
          ) : null}
        </div>
        <div className="grid content-end gap-6 px-4 pt-3 pb-5 sm:px-6 sm:pb-6 lg:min-h-[30rem] lg:px-8 lg:pt-6 lg:pb-8">
          <nav aria-label={t('animals.sheet.breadcrumb')} className="text-ui text-ink-2 lg:self-start">
            <Link href={archived ? '/mes-animaux/liste' : '/mes-animaux'} className="cv-hit inline-flex items-center gap-1.5 text-ink-2 no-underline hover:text-ink hover:underline">
              <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
              {t('animals.myAnimals')}
            </Link>
          </nav>
          <div className="min-w-0">
            <h1 className={cx('m-0 wrap-anywhere text-ink', animal.name.length > LONG_NAME ? 'text-h2' : 'text-display')}>{animal.name}</h1>
            <p className="m-0 mt-2 text-body text-ink-2">
              {[sameName(common, latin) ? undefined : common, sex].filter(Boolean).join(', ')}
              {latin ? (
                <>
                  {(common && !sameName(common, latin)) || sex ? ' · ' : null}
                  <Link href={speciesPath(animal.speciesId)} className="cv-hit text-ink-2 underline decoration-1 underline-offset-4 hover:text-ink">
                    <span className="sr-only">{t('animals.sheet.speciesGuide')} : </span>
                    <i lang="la" className="latin">
                      {latin}
                    </i>
                  </Link>
                </>
              ) : null}
            </p>
          </div>
          <SheetSummary animal={animal} measurements={measurements} medications={medications} vaccinations={vaccinations} appointments={appointments} unit={unit} now={now} locale={locale} />
          <div className="hidden flex-wrap gap-2 lg:flex">
            {archived ? null : (
              <ActionMenu label={t('animals.sheet.addLabel', { name: animal.name })} actions={addActions} variant="primary" size="md">
                <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
                {t('common.add')}
              </ActionMenu>
            )}
            <Link href={animalCarnetPath(animal.id)} className={buttonClasses({ variant: 'secondary', className: 'bg-transparent' })}>
              <FileText size={18} strokeWidth={1.75} aria-hidden="true" />
              {t('carnetPrint.title')}
            </Link>
            <ActionMenu label={t('animals.sheet.moreActions', { name: animal.name })} actions={[speciesAction, ...moreActions]} variant="secondary" size="md" buttonClassName="min-w-11 bg-transparent px-0">
              <Ellipsis size={20} strokeWidth={1.75} aria-hidden="true" />
            </ActionMenu>
          </div>
        </div>
      </header>

      {sheet.status === 'error' ? <SectionError message={t('animals.sectionErrors.refreshFailed')} onRetry={reloadAnimal} /> : null}

      {archived ? (
        <Card as="section" aria-labelledby="archived-title" tone="sunken" padding="md">
          <h2 id="archived-title" className="m-0 font-display text-h4 font-semibold text-ink">
            {t(`animals.archive.banner.${reason}.title`, { name: animal.name })}
          </h2>
          <p className="m-0 mt-1 max-w-prose text-body text-ink-2">{t(`animals.archive.banner.${reason}.text`, { name: animal.name })}</p>
          <p className="m-0 mt-2 text-meta text-ink-2">{t('animals.archive.since', { date: formatDay(animal.archivedAt, locale) ?? '' })}</p>
          {limitReached ? (
            <p role="alert" className="m-0 mt-3 max-w-prose text-ui text-ink">
              {t('animals.archive.limit', { name: animal.name })}
            </p>
          ) : null}
          {/* Après un décès, le geste reste dans le menu : personne ne propose de « réactiver ». */}
          {reason === 'deceased' ? null : (
            <Button variant="quiet" size="sm" className="mt-3" onClick={() => void reactivate()} loading={reactivating} iconStart={<ArchiveRestore size={16} strokeWidth={1.75} />}>
              {t('animals.archive.reactivate')}
            </Button>
          )}
        </Card>
      ) : null}

      {animal.allergies ? (
        <Alert severity="warning" title={t('animals.identity.allergies')}>
          <span className="text-body font-medium whitespace-pre-line text-ink">{animal.allergies}</span>
        </Alert>
      ) : null}

      {alerts.length > 0 ? (
        <ul className="m-0 grid list-none gap-2 p-0" aria-label={t('today.alertsTitle')}>
          {alerts.map((alert) => {
            const text = alertText(alert);
            const weighing = alert.kind === 'weighingOld';
            const vaccine = alert.kind === 'vaccineOverdue' || alert.kind === 'vaccineSoon' ? alert.subject : undefined;
            return (
              <li key={`${alert.kind}-${alert.subject ?? ''}`}>
                <Alert
                  severity={alert.level === 'urgent' ? 'urgent' : 'warning'}
                  severityLabel={alert.level === 'urgent' ? t('today.urgent') : undefined}
                  title={text.title}
                  action={
                    <div className="flex flex-wrap gap-2">
                      <Button variant="secondary" size="sm" onClick={() => request(weighing ? 'weighing' : 'appointment')}>
                        {t(weighing ? 'animals.measurements.add' : 'animals.vetAppointments.add')}
                      </Button>
                      {vaccine ? (
                        <Button variant="quiet" size="sm" onClick={() => requestVaccine(vaccine)}>
                          {t('animals.vaccinations.renewShort')}
                        </Button>
                      ) : null}
                    </div>
                  }
                >
                  {text.body}
                </Alert>
              </li>
            );
          })}
        </ul>
      ) : null}

      <section id="espace-sante" className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="m-0 text-h3">{t('healthSpace.title')}</h2>
          <Button variant="secondary" size="sm" loading={refreshingHealth} onClick={() => void refreshHealth()} iconStart={<RefreshCw size={16} aria-hidden="true" />}>{t('vaccinationVisit.refresh')}</Button>
        </div>
        <div role="group" aria-label={t('healthSpace.title')} className="grid grid-cols-3 gap-2">
          {([{ key: 'health', icon: BookOpen }, { key: 'vaccines', icon: Syringe }, { key: 'medical', icon: Stethoscope }] as const).map(({ key, icon: Icon }) => (
            <button type="button" key={key} aria-pressed={healthTab === key} onClick={() => setHealthTab(key)}
              className={cx('flex min-h-16 flex-col items-center justify-center gap-1 rounded-card border px-2 py-3 text-center text-ui font-medium', healthTab === key ? 'border-accent bg-accent-soft text-ink' : 'border-line bg-surface text-ink-2 hover:bg-sunken')}>
              <Icon size={22} aria-hidden="true" />
              {t(`healthSpace.${key}`)}
            </button>
          ))}
        </div>
        {!archived && !guest && token ? <OwnerVisit key={animal.id} animalId={animal.id} token={token} premium={premium} /> : null}
      </section>
      <div className="grid grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-12 lg:grid-rows-[auto_auto_1fr]">
        <Card as="section" id="historique-medical" title={t(healthTab === 'medical' ? 'healthSpace.history' : archived ? 'animals.sheet.lastEvents' : 'animals.sheet.timelineTitle')} titleId="sheet-timeline-title" className={cx('lg:col-span-7', healthTab === 'vaccines' && 'hidden')}>
          {healthTab === 'medical' && (
            <MedicalFilters premium={premium} filters={activeFilters} onChange={(values) => setMedicalFilters({ animalId: animal.id, values })} />
          )}
          {timelineLoading ? (
            <SkeletonGroup label={t('common.loading')}>
              <SkeletonText lines={3} />
            </SkeletonGroup>
          ) : timeline.length === 0 ? (
            <p className="m-0 text-ui text-ink-2">{t('animals.sheet.timelineEmpty')}</p>
          ) : visibleTimeline.length === 0 ? (
            <p className="m-0 text-ui text-ink-2" role="status">{t('healthSpace.filters.empty')}</p>
          ) : (
            <CareTimeline
              label={t('animals.sheet.timelineLabel', { name: animal.name })}
              statusLabels={{
                done: t('animals.sheet.recorded'),
                due: t('today.status.due'),
                overdue: t('today.status.overdue'),
                planned: t('today.status.planned'),
                skipped: t('today.status.skipped'),
              }}
              allDayLabel={t('today.allDayShort')}
              items={visibleTimeline.map((entry) => ({
                id: entry.id,
                date: entry.date,
                allDay: entry.allDay,
                title: entry.title,
                detail: entry.detail,
                status: entry.status,
                kind: t(`animals.sheet.kinds.${entry.kind}`),
              }))}
            />
          )}
        </Card>

        {/* Sommaire : ce que l'on vient lire ou noter ; le carnet imprimable a son bouton en haut et en bas d'écran. */}
        <nav aria-label={t('animals.sheet.sectionsNav')} className="noprint lg:order-first lg:col-span-12">
          <ul className="m-0 grid list-none grid-cols-2 gap-px overflow-hidden rounded-card border border-line bg-line p-0 sm:grid-cols-3 lg:-mx-3 lg:flex lg:flex-wrap lg:gap-1 lg:border-0 lg:bg-transparent">
            {sections.filter(({ id }) => tabForSection(id) === healthTab).map(({ id, label, count }) => (
              <li key={id} className="bg-surface last:odd:col-span-2 sm:last:odd:col-span-1 lg:bg-transparent">
                <a
                  href={`#${id}`}
                  className="flex h-full min-h-11 items-center justify-between gap-2 px-3 py-2 text-ui leading-tight font-medium text-ink no-underline transition-colors hover:bg-sunken lg:rounded-control lg:text-ink-2 lg:hover:text-ink"
                >
                  {label}
                  {count ? <span className="font-mono text-meta font-normal text-ink-2">{count}</span> : null}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="grid min-w-0 content-start gap-5 sm:gap-6 lg:col-span-7">
          <div className={cx('gap-5 sm:gap-6', healthTab === 'health' ? 'grid' : 'hidden')}>
            <Card as="section" title={t('healthSpace.vaccineSummary')} titleId="sheet-vaccine-summary-title">
              {vaccinations.status !== 'ready' ? <p className="m-0 text-ui text-ink-2">{t(vaccinations.status === 'loading' ? 'common.loading' : 'animals.sheet.notLoaded')}</p> : currentBoosters(vaccinations.items).length === 0 ? <p className="m-0 text-ui text-ink-2">{t('animals.vaccinations.noData')}</p> :
                <ul className="m-0 grid list-none gap-3 p-0">{currentBoosters(vaccinations.items).map((v) => (
                  <li key={v.id} className="border-b border-line pb-2">
                    <p className="m-0 font-medium">{v.name}</p>
                    <p className="m-0 text-ui text-ink-2">{[formatDay(v.date, locale), v.vetName].filter(Boolean).join(' · ')}</p>
                    <p className="m-0 text-meta text-ink-2">{t(v.professionalVerifiedAt ? 'vaccinationVisit.verified' : v.visitSubmittedAt ? 'vaccinationVisit.fromVisit' : 'vaccinationVisit.personal')}</p>
                  </li>
                ))}</ul>}
              <Button variant="secondary" size="sm" onClick={() => setHealthTab('vaccines')}>{t('healthSpace.vaccines')}</Button>
            </Card>
            <MeasurementsSection {...shared} records={measurements} kind={kind} unit={unit} onUnitChange={changeUnit} createRequest={requests.weighing} />
            {archived ? null : (
              <>
                {routines.status === 'error' ? <SectionError message={t('animals.sheet.routinesFailed')} onRetry={routines.reload} /> : null}
                <RoutinesSection animal={animal} token={token} routines={routines.items} onRefresh={routines.reload} onToast={notifyInfo} />
              </>
            )}
            <HabitatReadingsCard animalId={animal.id} species={species} readOnly={archived} />
            <BreedingSection {...shared} records={breeding} kind={kind} premium={premium} createRequest={requests.breeding} />
          </div>
          <div className={cx('gap-5 sm:gap-6', healthTab === 'vaccines' ? 'grid' : 'hidden')}>
            <VaccinationsSection {...shared} records={vaccinations} createRequest={requests.vaccine} renewName={renewName} />
          </div>
          <div className={cx('gap-5 sm:gap-6', healthTab === 'medical' ? 'grid' : 'hidden')}>
            <VetAppointmentsSection {...shared} records={appointments} createRequest={requests.appointment} />
            <MedicationsSection {...shared} records={medications} createRequest={requests.treatment} />
            <HealthRecordsSection {...shared} records={healthRecords} createRequest={requests.note} />
          </div>
        </div>

        <div className="grid min-w-0 content-start gap-5 sm:gap-6 lg:col-span-5 lg:col-start-8 lg:row-span-2 lg:row-start-2">
          <div className={cx('gap-5 sm:gap-6', healthTab === 'health' ? 'grid' : 'hidden')}>
          <IdentitySection animal={animal} onEdit={() => editFrom('health')} />
          {family ? <FamilySection animal={animal} offspring={offspring} onEdit={() => editFrom('family')} /> : null}
          </div>
          <CarnetExportSection animal={animal} token={token} notify={notify} />
          <div className={cx('gap-5 sm:gap-6', healthTab === 'health' ? 'grid' : 'hidden')}>
          <AnimalExpensesLink animalId={animal.id} name={animal.name} />
          {/* Invité : la page publique (QR) demande un compte — action retirée, raison expliquée. */}
          {archived ? null : guest ? (
            <GuestFeatureNote>{t('guest.publicLinkNote')}</GuestFeatureNote>
          ) : (
            <ShareQrSection animal={animal} token={token} locale={locale} />
          )}
          {/* Un animal archivé n'attend plus de conseils : la fiche de l'espèce reste au bout du lien. */}
          {archived ? null : (
            <>
              <Card as="section" title={t('species.careAdvice')} titleId="care-advice-title">
                {info.status === 'loading' ? (
                  <SkeletonGroup label={t('common.loading')}>
                    <SkeletonText lines={3} />
                  </SkeletonGroup>
                ) : info.status === 'error' ? (
                  <SectionError message={t('animals.sheet.speciesFailed')} onRetry={info.retry} />
                ) : (
                  <div className="grid justify-items-start gap-4">
                    {tip ? (
                      <Tip label={t('today.tipLabel')} source={t('today.tipSource', { species: common ?? latin ?? '' })}>
                        {tip.kind === 'prevention'
                          ? t('today.tipPrevention', { topic: tip.topic, text: tip.text })
                          : tip.temperature && tip.humidity
                            ? t('today.tipHabitat', { temperature: tip.temperature, humidity: tip.humidity })
                            : tip.temperature
                              ? t('today.tipTemperature', { temperature: tip.temperature })
                              : t('today.tipHumidity', { humidity: tip.humidity ?? '' })}
                      </Tip>
                    ) : (
                      <ul className="m-0 grid gap-1.5 pl-5 text-ui text-ink">
                        <li>{t('animals.defaultCareTips.environment')}</li>
                        <li>{t('animals.defaultCareTips.feeding')}</li>
                        <li>{t('animals.defaultCareTips.equipment')}</li>
                        <li>{t('animals.defaultCareTips.illness')}</li>
                      </ul>
                    )}
                    <Link href={guidePath(animal.speciesId)} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
                      {t('guides.open')}
                    </Link>
                    <DangersLink group={dangerGroupOf(species)} />
                  </div>
                )}
              </Card>
              <SpeciesInfoTabs species={species} speciesHealth={info.health} speciesLegislation={info.legislation} speciesEquipment={info.equipment} speciesFood={info.food} />
            </>
          )}
          </div>
        </div>
      </div>

      {/* Barre d'actions collante (téléphone et tablette) : une rangée, au-dessus des onglets. */}
      <div
        role="group"
        aria-label={t('animals.sheet.actionsLabel', { name: animal.name })}
        className="noprint fixed inset-x-0 bottom-[calc(var(--tabbar-h,60px)+env(safe-area-inset-bottom,0px))] z-20 flex gap-2 border-t border-line-strong bg-paper px-[max(var(--gutter,16px),env(safe-area-inset-left,0px))] py-2 lg:hidden"
      >
        {archived ? null : (
          <ActionMenu label={t('animals.sheet.addLabel', { name: animal.name })} actions={addActions} variant="primary" size="md" align="start" className="flex-1" buttonClassName="w-full">
            <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
            {t('common.add')}
          </ActionMenu>
        )}
        <Link href={animalCarnetPath(animal.id)} className={buttonClasses({ variant: 'secondary', className: archived ? 'flex-1' : undefined })}>
          <FileText size={18} strokeWidth={1.75} aria-hidden="true" />
          {t('animals.sheet.carnetShort')}
        </Link>
        <ActionMenu label={t('animals.sheet.moreActions', { name: animal.name })} actions={[speciesAction, ...moreActions]} variant="secondary" size="md" buttonClassName="min-w-11 px-0">
          <Ellipsis size={20} strokeWidth={1.75} aria-hidden="true" />
        </ActionMenu>
      </div>

      {dialog?.kind === 'edit' ? (
        <EditAnimalModal
          animal={animal}
          species={{ common: sameName(common, latin) ? undefined : common, latin }}
          hasOffspring={offspring.items.length > 0}
          token={token}
          start={dialog.start}
          onClose={closeDialog}
          onSaved={async () => {
            notify(t('animals.forms.saved'), 'success');
            await reloadAnimal();
          }}
        />
      ) : null}
      {dialog?.kind === 'archive' ? <ArchiveDialog animal={animal} token={token} onClose={closeDialog} onArchived={reloadAnimal} /> : null}
      {dialog?.kind === 'delete' ? (
        <DeleteAnimalDialog
          animal={animal}
          token={token}
          sheet={sheet}
          onClose={closeDialog}
          onArchiveInstead={archived ? undefined : () => setDialog({ kind: 'archive' })}
          onDeleted={() => {
            setFlash({ key: 'animals.remove.done', values: { name: animal.name } });
            router.push('/mes-animaux/liste');
          }}
        />
      ) : null}
      <ConfirmDelete
        open={dialog?.kind === 'photo'}
        title={t('animals.photo.removeTitle', { name: animal.name })}
        message={t('animals.photo.removeText')}
        busy={photoBusy}
        error={photoError}
        confirmLabel={t('animals.photo.remove')}
        onConfirm={() => {
          void savePhotos([], t('animals.photo.removed')).then((ok) => (ok ? closeDialog() : setPhotoError(t('animals.photoUpdateError'))));
        }}
        onCancel={closeDialog}
      />

      {toast ? <Toast key={toast.message} message={toast.message} type={toast.type} onClose={closeToast} /> : null}
    </div>
  );
}
