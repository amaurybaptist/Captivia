'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { Link } from '@/i18n/navigation';
import UndoToast from '@/components/UndoToast';
import { GuestEntry } from '@/components/guest/GuestEntry';
import MetricPanel from '@/components/habitat/readings/MetricPanel';
import ReadingForm from '@/components/habitat/readings/ReadingForm';
import { useFieldLabel } from '@/components/habitat/readings/shared';
import { Alert, AnimalSilhouette, Button, Card, EmptyState, Field, Modal, SectionHeader, Skeleton, SkeletonGroup, buttonClasses, cx, silhouetteKindOf } from '@/components/ui';
import { ApiError, api, type Animal } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { MAX_READINGS, createReading, deleteReading, loadReadings, readingInputOf, updateReading, type Reading, type ReadingField, type ReadingInput } from '@/lib/habitat/readings/api';
import { HABITAT_KINDS, assess, fieldsFor, habitatProfile, holdsWater, isOutside, rangeFor, type HabitatKind } from '@/lib/habitat/readings/metrics';
import { identityOf, type IdentifiableSpecies } from '@/lib/habitat/readings/identity';
import { kindOf, storeKind, storedKind } from '@/lib/habitat/readings/kind';
import { PERIODS, inPeriod, latestOf, periodStart, seriesOf, sortReadings, type Period } from '@/lib/habitat/readings/series';
import { draftFor, type Draft } from '@/lib/new-id';
import { animalDetailPath } from '@/lib/platform';
import { daysFrom } from '@/lib/today';
import ReadingHistory from './ReadingHistory';

/** Au-delà, une mesure hors plage ne dit plus rien d'aujourd'hui : elle reste dans sa courbe, sans alerte. */
const ALERT_DAYS = 30;

type AnimalRecord = Animal & { archivedAt?: string | null };
type Status = 'loading' | 'ready' | 'notFound' | 'error';

const API_ERRORS = { codes: { ANIMAL_ARCHIVED: 'habitatReadings.errors.archived', READING_EMPTY: 'habitatReadings.errors.empty' } };

/** Relevés d'habitat d'un animal ; `id` vient de la route web `[id]` ou du `?id=` de l'app mobile. */
export default function ReadingsView({ id }: { id: string }) {
  const t = useTranslations();
  const r = useTranslations('habitatReadings');
  const locale = useLocale();
  const { user, token, isLoading: authLoading } = useAuth();
  const fieldLabel = useFieldLabel();

  const [status, setStatus] = useState<Status>('loading');
  const [animal, setAnimal] = useState<AnimalRecord | null>(null);
  const [species, setSpecies] = useState<IdentifiableSpecies | null>(null);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [kindChoice, setKindChoice] = useState<HabitatKind | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [period, setPeriod] = useState<Period>('month');
  /** Change après chaque enregistrement : le formulaire repart vide. */
  const [formKey, setFormKey] = useState(0);
  /** Le même relevé renvoyé après une réponse perdue garde son identifiant : pas de doublon. */
  const draft = useRef<Draft | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [message, setMessage] = useState('');
  const [editing, setEditing] = useState<Reading | null>(null);
  const [editError, setEditError] = useState('');
  const [removed, setRemoved] = useState<Reading | null>(null);
  const [listError, setListError] = useState('');

  useEffect(() => {
    if (authLoading || !token || !id) return;
    let cancelled = false;
    let shown = false;
    (async () => {
      try {
        const data = (await api.getAnimal(id, token)) as AnimalRecord;
        if (cancelled) return;
        // Sans fiche d'espèce, la page reste utilisable : le type d'habitat se choisit.
        const info = (await api.getSpecies(String(data.speciesId)).catch(() => null)) as IdentifiableSpecies | null;
        if (cancelled) return;
        const complete = await loadReadings(id, token, (items, first) => {
          if (cancelled) return false;
          if (first) {
            setAnimal(data);
            setSpecies(info);
            setKindChoice(storedKind(id));
            setStatus('ready');
            shown = true;
          }
          setReadings((all) => (first ? items : sortReadings([...all, ...items.filter((item) => !all.some((known) => known.id === item.id))])));
          return true;
        });
        if (!cancelled) setTruncated(!complete);
      } catch (err) {
        if (cancelled) return;
        // Seule la suite de l'historique manque : ce qui est à l'écran, saisie comprise, y reste.
        if (shown) return setListError(t('apiErrors.unavailable'));
        const missing = err instanceof ApiError && (err.status === 404 || err.status === 403);
        setStatus(missing ? 'notFound' : 'error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, token, id, attempt, t]);

  const { scientificName, animalClass } = identityOf(species);
  const profile = useMemo(() => habitatProfile(scientificName, animalClass), [scientificName, animalClass]);
  const kind = profile ? kindOf(profile, kindChoice) : null;

  const refreshNow = useCallback(() => setNow(new Date()), []);
  // Page laissée ouverte : « aujourd'hui » et la plage de nuit suivent l'heure.
  useEffect(() => {
    const timer = setInterval(refreshNow, 60_000);
    document.addEventListener('visibilitychange', refreshNow);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshNow);
    };
  }, [refreshNow]);

  if (!authLoading && !user) return <GuestEntry />;

  if (authLoading || status === 'loading') {
    return (
      <div className="cv-container py-6 sm:py-8">
        <SkeletonGroup label={t('common.loading')} className="grid gap-6">
          <Skeleton width={220} />
          <Skeleton width="45%" height={40} />
          <Skeleton shape="block" height={300} />
          <Skeleton shape="block" height={360} />
        </SkeletonGroup>
      </div>
    );
  }

  if (!animal || status !== 'ready') {
    return (
      <div className="cv-container py-6 sm:py-8">
        <EmptyState
          size="page"
          headingLevel={1}
          title={status === 'notFound' ? t('animals.notFound') : r('loadErrorTitle')}
          benefit={status === 'notFound' ? t('animals.sheet.errorBenefit') : t('apiErrors.unavailable')}
          illustration={<AnimalSilhouette kind="other" size={72} />}
          action={
            status === 'error' ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setStatus('loading');
                  setAttempt((n) => n + 1);
                }}
              >
                {t('common.retry')}
              </Button>
            ) : (
            <Link href="/mes-animaux" className={buttonClasses({ variant: 'secondary' })}>
              {t('animals.sheet.back')}
            </Link>
            )
          }
        />
      </div>
    );
  }

  const breadcrumb = (
    <nav aria-label={t('animals.sheet.breadcrumb')} className="text-ui text-ink-2">
      <ol className="m-0 flex list-none flex-wrap items-center gap-2 p-0">
        <li>
          <Link href="/mes-animaux" className="text-ink-2 underline decoration-1 underline-offset-2 hover:text-ink">
            {t('animals.myAnimals')}
          </Link>
        </li>
        <li aria-hidden="true">/</li>
        <li>
          <Link href={animalDetailPath(animal.id)} className="text-ink-2 underline decoration-1 underline-offset-2 hover:text-ink">
            {animal.name}
          </Link>
        </li>
        <li aria-hidden="true">/</li>
        <li aria-current="page" className="text-ink">
          {r('title')}
        </li>
      </ol>
    </nav>
  );

  if (!profile || !kind) {
    return (
      <div className="cv-container grid gap-6 py-6 sm:py-8">
        {breadcrumb}
        <EmptyState
          size="page"
          headingLevel={1}
          title={r('notConcernedTitle')}
          benefit={r('notConcernedText')}
          illustration={<AnimalSilhouette kind={silhouetteKindOf(animalClass)} size={72} />}
          action={
            <Link href={animalDetailPath(animal.id)} className={buttonClasses({ variant: 'secondary' })}>
              {r('backToSheet', { name: animal.name })}
            </Link>
          }
        />
      </div>
    );
  }

  const archived = Boolean(animal.archivedAt);
  const start = periodStart(period, now);
  const visible = inPeriod(readings, start);
  const { main, more } = fieldsFor(kind, profile);
  const ordered: ReadingField[] = [...main, ...more, 'waterChangePercent'];
  const everyField: ReadingField[] = [...ordered, ...(['hotspotC', 'humidity', 'ph', 'salinity', 'ammonia', 'nitrite', 'nitrate', 'gh', 'kh'] as const).filter((f) => !ordered.includes(f))];
  const panels = everyField.flatMap((field) => {
    const latest = latestOf(readings, field);
    return latest ? [{ field, latest, range: rangeFor(field, kind, profile) }] : [];
  });
  const outside = panels.filter(({ latest, range }) => daysFrom(latest.at, now) >= -ALERT_DAYS && isOutside(assess(latest.value, range, latest.at)));

  const chooseKind = (value: HabitatKind) => {
    setKindChoice(value);
    storeKind(animal.id, value);
  };

  /** Ce que le relevé apprend, tout de suite : ce qui sort de sa plage, sinon que tout y est. */
  const savedMessage = (created: Reading, first: boolean): string => {
    const at = new Date(created.takenAt);
    const compared = everyField.flatMap((field) => {
      const value = created[field];
      const found = value === null ? null : assess(value, rangeFor(field, kind, profile), at);
      return found ? [{ field, found }] : [];
    });
    const out = compared.filter(({ found }) => isOutside(found));
    const parts = [r(first ? 'savedFirst' : 'saved')];
    if (out.length > 0) {
      parts.push(r('savedOutside', { metrics: out.map(({ field }) => fieldLabel(field, kind, profile)).join(', ') }));
      if (out.some(({ field }) => rangeFor(field, kind, profile)?.aboveTap)) parts.push(r('tapWater'));
    }
    else if (compared.length > 0 && compared.every(({ found }) => found === 'within')) parts.push(r('savedWithin', { count: compared.length }));
    if (first) parts.push(r('savedNext'));
    return parts.join(' ');
  };

  const save = async (input: ReadingInput) => {
    if (!token) return;
    setSubmitting(true);
    setFormError('');
    setMessage('');
    try {
      draft.current = draftFor(draft.current);
      const created = await createReading(animal.id, token, { ...input, id: draft.current.id });
      draft.current = null;
      setReadings((all) => sortReadings([created, ...all.filter((item) => item.id !== created.id)]));
      refreshNow();
      setFormKey((n) => n + 1);
      setMessage(savedMessage(created, readings.length === 0));
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) draft.current = null;
      setFormError(t(errorKey(err, API_ERRORS)));
    } finally {
      setSubmitting(false);
    }
  };

  const saveEdit = async (input: ReadingInput) => {
    if (!token || !editing) return;
    setSubmitting(true);
    setEditError('');
    try {
      const updated = await updateReading(animal.id, editing.id, token, input);
      setReadings((all) => sortReadings(all.map((item) => (item.id === updated.id ? updated : item))));
      refreshNow();
      setEditing(null);
    } catch (err) {
      setEditError(t(errorKey(err, API_ERRORS)));
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async (reading: Reading) => {
    if (!token) return;
    setListError('');
    setReadings((all) => all.filter((item) => item.id !== reading.id));
    try {
      await deleteReading(animal.id, reading.id, token);
      setRemoved(reading);
    } catch (err) {
      // Déjà supprimé (réponse perdue, autre appareil) : le résultat voulu est là.
      if (err instanceof ApiError && err.status === 404) return setRemoved(reading);
      setReadings((all) => sortReadings([...all, reading]));
      setListError(t(errorKey(err, API_ERRORS)));
    }
  };

  const undo = async () => {
    if (!token || !removed) return;
    const reading = removed;
    setRemoved(null);
    setListError('');
    try {
      const restored = await createReading(animal.id, token, { ...readingInputOf(reading), id: reading.id });
      setReadings((all) => sortReadings([...all.filter((item) => item.id !== restored.id), restored]));
    } catch (err) {
      // Le relevé n'est pas perdu : « Rétablir » reste proposé, sans risque de doublon.
      setRemoved(reading);
      setListError(t(errorKey(err, API_ERRORS)));
    }
  };

  return (
    <div className="cv-container grid gap-6 py-6 sm:py-8">
      {breadcrumb}
      <SectionHeader
        title={r('title')}
        latin={scientificName}
        description={r(profile.speciesId ? 'leadKnown' : 'leadUnknown', { name: animal.name, kind: r(`kinds.${kind}`) })}
      />

      <div className="grid min-w-0 gap-8">
        <div className="grid min-w-0 gap-4">
          {archived ? (
            <Alert severity="info" title={r('archived', { name: animal.name })}>
              {readings.length === 0 ? r('emptyTitle') : null}
            </Alert>
          ) : (
            <Card as="section" title={r('formTitle')} titleId="reading-form-title" className="grid gap-1">
              {!profile.certain ? (
                <Field label={r('kindLabel')} hint={r('kindHint')} className="mb-5 max-w-sm">
                  <select value={kind} onChange={(e) => chooseKind(e.target.value as HabitatKind)} className="w-full">
                    {HABITAT_KINDS.map((value) => (
                      <option key={value} value={value}>
                        {r(`kinds.${value}`)}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : null}
              <ReadingForm key={formKey} kind={kind} profile={profile} readings={readings} now={now} submitting={submitting} error={formError} onSubmit={(input) => void save(input)} />
              <p role="status" className={cx('m-0 text-ui font-medium text-ink', message && 'mt-3')}>
                {message}
              </p>
            </Card>
          )}
        </div>

        <div className="grid min-w-0 gap-8">
          {listError ? <Alert severity="warning" title={listError} /> : null}
          {readings.length === 0 ? (
            archived ? null : <EmptyState title={r('emptyTitle')} benefit={r(holdsWater(kind) ? 'emptyWater' : 'emptyAir')} headingLevel={2} />
          ) : (
            <>
              {outside.length > 0 ? (
                <Alert severity="warning" title={r('outsideTitle', { count: outside.length })}>
                  <p className="m-0">{outside.map(({ field }) => fieldLabel(field, kind, profile)).join(' · ')}</p>
                  {outside.some(({ range }) => range?.aboveTap) ? <p className="m-0 mt-1">{r('tapWater')}</p> : null}
                  <p className="m-0 mt-1">{r('vet', { name: animal.name })}</p>
                </Alert>
              ) : null}

              <section aria-labelledby="curves-title" className="grid gap-4">
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                  <h2 id="curves-title" className="m-0 font-display text-h3 text-ink">
                    {r('curvesTitle')}
                  </h2>
                  <div role="group" aria-label={r('periodLabel')} className="flex rounded-control border border-line-field bg-surface">
                    {PERIODS.map((value) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={period === value}
                        onClick={() => setPeriod(value)}
                        className={cx(
                          'min-h-11 rounded-[calc(var(--radius-control)-1px)] px-4 text-ui font-medium transition-colors',
                          period === value ? 'bg-accent text-on-accent' : 'text-ink-2 hover:text-ink',
                        )}
                      >
                        {r(`periods.${value}`)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {panels.map(({ field, latest, range }) => (
                    <MetricPanel
                      key={field}
                      field={field}
                      label={fieldLabel(field, kind, profile)}
                      kind={kind}
                      fish={profile.fish}
                      range={range}
                      latest={latest}
                      points={seriesOf(visible, field)}
                      from={start}
                      now={now}
                      recent={daysFrom(latest.at, now) >= -ALERT_DAYS}
                    />
                  ))}
                </div>
              </section>

              <section aria-labelledby="history-title" className="grid gap-4">
                <h2 id="history-title" className="m-0 font-display text-h3 text-ink">
                  {r('historyTitle')}
                </h2>
                <Card>
                  <ReadingHistory
                    readings={readings}
                    kind={kind}
                    profile={profile}
                    readOnly={archived}
                    onEdit={(reading) => {
                      setEditError('');
                      refreshNow();
                      setEditing(reading);
                    }}
                    onDelete={(reading) => void remove(reading)}
                  />
                </Card>
                {truncated ? <p className="m-0 text-ui text-ink-2">{r('truncated', { count: new Intl.NumberFormat(locale).format(MAX_READINGS) })}</p> : null}
              </section>
            </>
          )}
        </div>
      </div>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={r('editTitle')} dismissible={!submitting} closeOnOverlayClick={false}>
        {editing ? (
          <ReadingForm
            key={editing.id}
            kind={kind}
            profile={profile}
            readings={readings}
            initial={editing}
            now={now}
            submitting={submitting}
            error={editError}
            onSubmit={(input) => void saveEdit(input)}
            onCancel={() => setEditing(null)}
          />
        ) : null}
      </Modal>
      <div role="status">{removed ? <UndoToast key={removed.id} message={r('deleted')} actionLabel={r('undo')} onUndo={() => void undo()} onClose={() => setRemoved(null)} /> : null}</div>
    </div>
  );
}
