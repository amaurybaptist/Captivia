'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { Link, useRouter } from '@/i18n/navigation';
import { api, type Medication, type ClinicalProvenance } from '@/lib/api';
import { collectContacts, currentBoosters, currentMedications, sortByDateDesc, type CarnetExport } from '@/lib/carnet';
import { buildCarnetHtml, canShareCarnetOnWeb, carnetFileName, shareCarnetOnWeb } from '@/lib/carnet-share';
import { dayKey, formatDay, localDayKey } from '@/lib/dates';
import { breedingCounted, breedingEventKey } from '@/lib/breeding';
import { frequencyText, nextIntakeText, treatmentState } from '@/lib/medications';
import { animalClassOf } from '@/lib/animal-class';
import { ageOf, formatAge, latinName, sheetDisplayName, type SpeciesSheet } from '@/lib/today';
import { SpeciesName } from '@/components/species/SpeciesName';
import { animalDetailPath, isNative } from '@/lib/platform';
import { loginHref } from '@/lib/return-path';
import { isShareCancelled, saveOrShareFile } from '@/lib/save-file';
import { formatWeight, weightUnitOf } from '@/lib/weight';
import { Button, Skeleton, SkeletonGroup, buttonClasses } from '@/components/ui';
import { OwnerVisit } from '@/components/vaccination-visit/OwnerVisit';
import PrintCurve from './PrintCurve';
import { CARNET_CSS } from './print-styles';

type Status = 'loading' | 'ready' | 'premium' | 'notFound' | 'error';

type SpeciesInfo = SpeciesSheet;

const EMPTY = '—';

const noopSubscribe = () => () => {};
/** `isNative()` lu après l'hydratation (le HTML exporté est celui du web). */
const useIsNative = () => useSyncExternalStore(noopSubscribe, isNative, () => false);
const useCanShareFile = () => useSyncExternalStore(noopSubscribe, canShareCarnetOnWeb, () => false);

function Section({
  title,
  keepTogether,
  children,
}: {
  title: string;
  keepTogether?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={`carnet-section${keepTogether ? ' carnet-keep' : ''}`}>
      <h2 className="carnet-h2">
        {title}
      </h2>
      {children}
    </section>
  );
}

interface Column<T> {
  header: string;
  /** Contenu de la cellule ; `null` : rien à dire. */
  cell: (row: T) => ReactNode;
}

/**
 * Tableau du carnet. Une colonne vide de bout en bout n'est pas imprimée. Les rôles sont explicites :
 * sur téléphone la feuille change `display`, ce qui retirerait au tableau sa sémantique. `compact` :
 * valeurs qui se lisent sans intitulé (« 62 g », « 21 cm »), posées en regard de la date.
 */
function Table<T>({ columns, rows, compact }: { columns: Column<T>[]; rows: T[]; compact?: boolean }) {
  const lines = rows.map((row) => columns.map((column) => column.cell(row) || null));
  const shown = columns.map((_, i) => i).filter((i) => i === 0 || lines.some((cells) => cells[i] !== null));
  return (
    <div className="carnet-table-wrap">
      <table className={compact ? 'carnet-table carnet-compact' : 'carnet-table'} role="table">
        <thead role="rowgroup">
          <tr role="row">
            {shown.map((i) => (
              <th key={columns[i].header} scope="col" role="columnheader">
                {columns[i].header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {lines.map((cells, line) => (
            <tr key={line} role="row">
              {shown.map((i) => (
                <td key={i} role="cell" data-label={columns[i].header} data-empty={cells[i] === null ? '' : undefined}>
                  {cells[i] ?? EMPTY}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Carnet imprimable d'un animal ; `id` vient de la route web `[id]` ou du `?id=` de l'app mobile. */
export default function CarnetPrintView({ id }: { id: string }) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const { user, token, isLoading: authLoading } = useAuth();

  const [status, setStatus] = useState<Status>('loading');
  const [carnet, setCarnet] = useState<CarnetExport | null>(null);
  const [species, setSpecies] = useState<SpeciesInfo | null>(null);
  const native = useIsNative();
  const canShareFile = useCanShareFile();
  const sheetRef = useRef<HTMLElement>(null);
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (authLoading) return;
    if (!user || !token) {
      router.push(loginHref());
      return;
    }
    if (!id) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await api.getCarnetExport(id, token);
        if (cancelled) return;
        setCarnet(data);
        setStatus('ready');
        try {
          const info = (await api.getSpecies(String(data.animal.speciesId), locale)) as SpeciesInfo;
          if (!cancelled) setSpecies(info);
        } catch {
          // Nom d'espèce facultatif : le carnet reste utilisable sans.
        }
      } catch (err) {
        if (cancelled) return;
        const code = (err as { status?: number } | null)?.status;
        setStatus(code === 403 ? 'premium' : code === 404 ? 'notFound' : 'error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, token, id, router, attempt, locale]);

  // Le titre du document devient le nom de fichier proposé par « Enregistrer en PDF ».
  const animalName = carnet?.animal.name;
  useEffect(() => {
    if (!animalName) return;
    const previous = document.title;
    document.title = `${t('carnetPrint.title')} - ${animalName}`;
    return () => {
      document.title = previous;
    };
  }, [animalName, t]);

  // Dernier jour que raconte le carnet : aujourd'hui, ou celui de l'archivage (la suite prévue n'a pas eu lieu).
  const archivedAt = carnet?.animal.archivedAt;
  const lastDay = localDayKey(archivedAt ? new Date(archivedAt) : new Date());
  const happened = (value?: string | null) => !archivedAt || (dayKey(value) ?? '') <= lastDay;

  const view = useMemo(() => {
    if (!carnet) return null;
    const s = carnet.sections ?? {};
    const medications = (s.medications ?? []).filter((m) => m.active || (dayKey(m.startDate) ?? '') <= lastDay);
    const vaccinations = s.vaccinations ?? [];
    const appointments = s.vetAppointments ?? [];
    // Animal archivé : plus rien n'est « en cours » ; tous les traitements forment l'historique.
    const archived = !!carnet.animal.archivedAt;
    const running = new Set((archived ? medications : currentMedications(medications)).map((m) => m.id));
    return {
      healthRecords: sortByDateDesc(s.healthRecords ?? [], (r) => r.date),
      measurements: sortByDateDesc(s.measurements ?? [], (m) => m.measuredAt),
      vaccinations: sortByDateDesc(vaccinations, (v) => v.date),
      boosters: new Set(currentBoosters(vaccinations).map((v) => v.id)),
      archived,
      treatments: medications.filter((m) => running.has(m.id)),
      pastTreatments: sortByDateDesc(
        medications.filter((m) => !running.has(m.id) && (dayKey(m.startDate) ?? '') <= lastDay),
        (m) => m.startDate,
      ),
      appointments: sortByDateDesc(appointments, (a) => a.date),
      breeding: sortByDateDesc(s.breedingRecords ?? [], (r) => r.date),
      contacts: collectContacts(vaccinations, appointments),
    };
  }, [carnet, lastDay]);

  const fmtDate = (value?: string | null) => formatDay(value, locale);
  const fmtDateTime = (value: string) => {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  };
  /** Date ou mesure en mono (chiffres tabulaires), lisible dans un tableau imprimé. */
  const mono = (value?: string | null) => (value ? <span className="carnet-mono">{value}</span> : null);
  const notes = (value?: string | null) => (value ? <span className="carnet-notes">{value}</span> : null);

  const source = (r: ClinicalProvenance) => r.visitSubmittedAt ? [
    t(r.professionalVerifiedAt ? 'vaccinationVisit.verified' : 'vaccinationVisit.fromVisit'),
    r.professionalName,
    r.professionalVerifiedAt ? [r.professionalCountry, r.professionalNumber].filter(Boolean).join(' ') : null,
  ].filter(Boolean).join(' · ') : null;
  const treatmentColumns: Column<Medication>[] = [
    { header: t('animals.medications.name'), cell: (m) => m.name },
    { header: t('carnetPrint.type'), cell: (m) => (m.kind && m.kind !== 'treatment' ? t(`animals.medications.kinds.${m.kind}`) : null) },
    { header: t('animals.medications.dose'), cell: (m) => [m.dose, m.unit].filter(Boolean).join(' ') },
    {
      header: t('animals.medications.frequency'),
      cell: (m) => [frequencyText(m, t), m.times?.join(', '), carnet?.animal.archivedAt ? null : nextIntakeText(m, localDayKey(new Date()), t, (day) => fmtDate(day) ?? day)].filter(Boolean).join(' · '),
    },
    {
      header: t('animals.medications.startDate'),
      cell: (m) =>
        treatmentState(m, lastDay) === 'upcoming' ? (
          <>
            {mono(fmtDate(m.startDate))} · {t(`animals.medications.states.${archivedAt ? 'notStarted' : 'upcoming'}`)}
          </>
        ) : (
          mono(fmtDate(m.startDate))
        ),
    },
    { header: t('animals.medications.endDate'), cell: (m) => mono(happened(m.endDate) ? fmtDate(m.endDate) : null) },
    { header: t('animals.medications.notes'), cell: (m) => notes(m.notes) },
    { header: t('healthSpace.source'), cell: source },
  ];
  const healthTypeLabel = (type: string) =>
    ['vaccine', 'surgery', 'specific_food', 'medical_history', 'analysis', 'document'].includes(type)
      ? t(`animals.healthRecordTypes.${type}`)
      : type;
  const appointmentStatusLabel = (value: string, date: string) =>
    value === 'done'
      ? t('animals.vetAppointments.statusDone')
      : value === 'cancelled'
        ? t('animals.vetAppointments.statusCancelled')
        : carnet?.animal.archivedAt
          ? null
          : new Date(date).getTime() < Date.now()
          ? t('animals.vetAppointments.statusToConfirm')
          : t('animals.vetAppointments.statusScheduled');

  // App native : `window.print()` est inopérant dans la WebView → fichier HTML autonome partagé.
  // Sur le web, le même fichier part par la feuille de partage du navigateur quand elle existe.
  const handleShare = async () => {
    const sheet = sheetRef.current;
    if (!sheet || !carnet) return;
    const title = `${t('carnetPrint.title')} - ${carnet.animal.name}`;
    setSharing(true);
    setShareError(false);
    try {
      const fileName = carnetFileName(carnet.animal.name, localDayKey(new Date()));
      const html = buildCarnetHtml({ lang: locale, title, css: CARNET_CSS, bodyHtml: sheet.outerHTML });
      if (native) await saveOrShareFile(new Blob([html], { type: 'text/html' }), fileName, title);
      else await shareCarnetOnWeb({ fileName, html, title });
    } catch (err) {
      if (!isShareCancelled(err)) {
        console.error('Error sharing carnet:', err);
        setShareError(true);
      }
    } finally {
      setSharing(false);
    }
  };

  const backHref = animalDetailPath(id ?? '');
  const backButton = (
    <Link href={backHref} className={buttonClasses({ variant: 'secondary' })}>
      <span aria-hidden="true">←</span> {t('carnetPrint.back')}
    </Link>
  );

  let body: ReactNode;
  if (status === 'ready' && carnet && view) {
    const { animal } = carnet;
    // Nom commun dans la langue du carnet, puis le binôme latin sans l'autorité (« Linnaeus, 1758 »).
    const latin = latinName(species);
    const speciesName = sheetDisplayName(species, locale);
    const scientific = speciesName && !speciesName.isLatin ? latin : undefined;
    const edited = fmtDateTime(carnet.exportedAt ?? new Date().toISOString()) ?? '';
    const kind = animalClassOf(species?.class, species?.profile?.category);
    const lastKg = view.measurements.find((m) => m.weightKg != null)?.weightKg;
    const unit = weightUnitOf(animal.id, lastKg, kind);
    const height = new Intl.NumberFormat(locale, { style: 'unit', unit: 'centimeter', maximumFractionDigits: 1 });
    const age = ageOf(animal.birthDate, animal.archivedAt ? new Date(animal.archivedAt) : new Date());
    const known = animal.sex === 'male' || animal.sex === 'female';

    body = (
      <>
        <div className="carnet-noprint mb-6 grid gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {backButton}
            <Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>{t('vaccinationVisit.refresh')}</Button>
            {native ? null : <Button onClick={() => window.print()}>{t('carnetPrint.print')}</Button>}
            {native || canShareFile ? (
              <Button variant={native ? 'primary' : 'secondary'} onClick={handleShare} loading={sharing}>
                {t('carnetPrint.share')}
              </Button>
            ) : null}
          </div>
          {token && !user?.isGuest && !animal.archivedAt ? <OwnerVisit key={animal.id} animalId={animal.id} token={token} premium={user?.isPremium === true} /> : null}
          <p className="m-0 max-w-prose text-ui text-ink-2">{t(native ? 'carnetPrint.shareHint' : 'carnetPrint.printHint')}</p>
          {shareError && (
            <p className="m-0 text-ui font-medium text-danger" role="alert">
              {t('carnetPrint.shareError')}
            </p>
          )}
        </div>

        <article className="carnet-sheet" ref={sheetRef}>
          <header className="carnet-header">
            <p className="carnet-brand">Captivia</p>
            <p className="carnet-edited">{t('carnetPrint.editedOn', { date: edited })}</p>
            <h1 className="carnet-title">{t('carnetPrint.title')}</h1>
          </header>

          <div className="carnet-subject">
            {animal.photos?.[0] ? (
              // eslint-disable-next-line @next/next/no-img-element -- document autonome : la balise part telle quelle dans le fichier partagé
              <img className="carnet-photo" src={animal.photos[0]} alt={t('today.photoAlt', { name: animal.name })} />
            ) : null}
            <div>
              <p className="carnet-name">{animal.name}</p>
              <p className="carnet-status">{t('vaccinationVisit.digitalRecord')}</p>
              {animal.archivedAt ? (
                <p className="carnet-status">
                  {animal.archiveReason === 'deceased' || animal.archiveReason === 'rehomed' ? <>{t(`animals.archive.status.${animal.archiveReason}`)} · </> : null}
                  {t('animals.archive.since', { date: fmtDate(animal.archivedAt) ?? '' })}
                </p>
              ) : null}
            </div>
          </div>

          {/* Première chose lue avant un soin : jamais enfouie dans l'identité. */}
          {animal.allergies ? (
            <dl className="carnet-allergies">
              <dt>{t('animals.identity.allergies')}</dt>
              <dd>{animal.allergies}</dd>
            </dl>
          ) : null}

          <Section title={t('carnetPrint.identity')} keepTogether>
            <dl className="carnet-identity">
              <div>
                <dt>{t('animals.species')}</dt>
                <dd>
                  {speciesName ? <SpeciesName display={speciesName} /> : `#${animal.speciesId}`}
                  {scientific && (
                    <em className="carnet-latin" lang="la">
                      {' '}({scientific})
                    </em>
                  )}
                </dd>
              </div>
              <div>
                <dt>{t('animals.sex')}</dt>
                <dd>{known ? t(`animals.${animal.sex}`) : t('carnetPrint.notSpecified')}</dd>
              </div>
              <div>
                <dt>{t('animals.identity.sterilized')}</dt>
                <dd>{animal.sterilized == null ? t('carnetPrint.notSpecified') : t(animal.sterilized ? 'animals.identity.yes' : 'animals.identity.no')}</dd>
              </div>
              <div>
                <dt>{t('carnetPrint.birthDate')}</dt>
                <dd>{mono(fmtDate(animal.birthDate)) ?? t('carnetPrint.notSpecified')}</dd>
              </div>
              {age ? <div><dt>{t('today.factAge')}</dt><dd>{formatAge(age, locale)}</dd></div> : null}
              {animal.identificationNumber ? (
                <div>
                  <dt>{t(`animals.identity.types.${animal.identificationType ?? 'other'}`)}</dt>
                  <dd className="carnet-mono">{animal.identificationNumber}</dd>
                </div>
              ) : null}
              {animal.groupName ? (
                <div>
                  <dt>{t('animals.family.group')}</dt>
                  <dd>{animal.groupName}</dd>
                </div>
              ) : null}
              {animal.father ? (
                <div>
                  <dt>{t('animals.family.father')}</dt>
                  <dd>{animal.father.name}</dd>
                </div>
              ) : null}
              {animal.mother ? (
                <div>
                  <dt>{t('animals.family.mother')}</dt>
                  <dd>{animal.mother.name}</dd>
                </div>
              ) : null}
              {animal.distinctiveMarks ? (
                <div className="carnet-wide">
                  <dt>{t('animals.identity.distinctiveMarks')}</dt>
                  <dd>{animal.distinctiveMarks}</dd>
                </div>
              ) : null}
              {animal.notes ? (
                <div className="carnet-wide">
                  <dt>{t('animals.notes')}</dt>
                  <dd>{notes(animal.notes)}</dd>
                </div>
              ) : null}
            </dl>
          </Section>

          <Section title={t('animals.vaccinations.title')}>
            {view.vaccinations.length === 0 ? (
              <p className="carnet-empty">{t('animals.vaccinations.noData')}</p>
            ) : (
              <div className="carnet-vaccines">
                {view.vaccinations.map((v) => (
                  <article key={v.id} className="carnet-vaccine">
                    <div className="carnet-vaccine-head">
                      <h3>{v.name}</h3>
                      <span className={v.professionalVerifiedAt ? 'carnet-vaccine-status carnet-vaccine-verified' : 'carnet-vaccine-status'}>
                        {t(v.professionalVerifiedAt ? 'vaccinationVisit.verified' : v.visitSubmittedAt ? 'vaccinationVisit.fromVisit' : 'vaccinationVisit.personal')}
                      </span>
                    </div>
                    <div className="carnet-vaccine-main">
                      <dl className="carnet-vaccine-facts">
                        <div><dt>{t('animals.vaccinations.date')}</dt><dd>{mono(fmtDate(v.date))}</dd></div>
                        {v.nextDueDate && view.boosters.has(v.id) && !view.archived ? <div className="carnet-vaccine-due"><dt>{t('animals.vaccinations.nextDue')}</dt><dd>{mono(fmtDate(v.nextDueDate))}</dd></div> : null}
                        {v.batchNumber ? <div><dt>{t('animals.vaccinations.batchNumber')}</dt><dd>{mono(v.batchNumber)}</dd></div> : null}
                        {v.barcode ? <div><dt>{t('vaccinationVisit.barcode')}</dt><dd>{mono(v.barcode)}</dd></div> : null}
                        {v.vetName ? <div><dt>{t('animals.vaccinations.vetName')}</dt><dd>{v.vetName}</dd></div> : null}
                        {v.professionalVerifiedAt && v.professionalNumber ? <div><dt>{t('vaccinationVisit.registration')}</dt><dd>{v.professionalCountry} {v.professionalNumber}</dd></div> : null}
                        {v.professionalVerifiedAt ? <div><dt>{t('vaccinationVisit.verifiedOn')}</dt><dd>{fmtDate(v.professionalVerifiedAt)}</dd></div> : null}
                        {v.notes ? <div className="carnet-wide"><dt>{t('animals.vaccinations.notes')}</dt><dd>{notes(v.notes)}</dd></div> : null}
                      </dl>
                      {v.labelPhoto ? <figure className="carnet-vaccine-label">
                        {/* eslint-disable-next-line @next/next/no-img-element -- image privée incluse dans le carnet autonome */}
                        <img src={v.labelPhoto} alt={t('vaccinationVisit.label')} />
                        <figcaption>{t('vaccinationVisit.label')}</figcaption>
                      </figure> : null}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </Section>

          <Section title={t(view.archived ? 'animals.medications.title' : 'carnetPrint.currentTreatments')}>
            {view.treatments.length === 0 ? <p className="carnet-empty">{view.archived ? EMPTY : t('carnetPrint.noTreatments')}</p> : <Table rows={view.treatments} columns={treatmentColumns} />}
            {view.pastTreatments.length > 0 ? (
              <>
                <h3 className="carnet-h3">{t('carnetPrint.pastTreatments')}</h3>
                <Table rows={view.pastTreatments} columns={treatmentColumns} />
              </>
            ) : null}
          </Section>

          <Section title={t('carnetPrint.healthHistory')}>
            {view.healthRecords.length === 0 ? (
              <p className="carnet-empty">{t('animals.healthRecordEmpty')}</p>
            ) : (
              <Table
                rows={view.healthRecords}
                columns={[
                  { header: t('animals.healthRecordDate'), cell: (r) => mono(fmtDate(r.date)) },
                  { header: t('carnetPrint.type'), cell: (r) => healthTypeLabel(r.type) },
                  { header: t('carnetPrint.healthTitle'), cell: (r) => r.title },
                  { header: t('animals.vaccinations.notes'), cell: (r) => notes(r.notes) },
                  { header: t('healthSpace.source'), cell: source },
                ]}
              />
            )}
          </Section>

          <Section title={t('animals.measurements.title')}>
            {view.measurements.length === 0 ? (
              <p className="carnet-empty">{t('animals.measurements.noData')}</p>
            ) : (
              <>
                <PrintCurve measurements={view.measurements} unit={unit} locale={locale} label={t('animals.weightChartLabel')} />
                <Table
                  compact
                  rows={view.measurements}
                  columns={[
                    { header: t('animals.measurements.date'), cell: (m) => mono(fmtDate(m.measuredAt)) },
                    { header: t('animals.measurements.weight'), cell: (m) => (m.weightKg == null ? null : mono(formatWeight(m.weightKg, locale, false, unit))) },
                    { header: t('animals.measurements.height'), cell: (m) => (m.heightCm == null ? null : mono(height.format(m.heightCm))) },
                    { header: t('animals.measurements.notes'), cell: (m) => notes(m.notes) },
                    { header: t('healthSpace.source'), cell: source },
                  ]}
                />

              </>
            )}
          </Section>

          <Section title={t('animals.vetAppointments.title')}>
            {view.appointments.length === 0 ? (
              <p className="carnet-empty">{t('animals.vetAppointments.noData')}</p>
            ) : (
              <Table
                rows={view.appointments}
                columns={[
                  { header: t('animals.vetAppointments.date'), cell: (a) => mono(a.visitSubmittedAt && a.status === 'done' ? fmtDate(a.date) : fmtDateTime(a.date)) },
                  { header: t('animals.vetAppointments.vetName'), cell: (a) => a.vetName },
                  { header: t('animals.vetAppointments.reason'), cell: (a) => a.reason },
                  { header: t('animals.vetAppointments.location'), cell: (a) => a.location },
                  { header: t('carnetPrint.status'), cell: (a) => <span className="carnet-nowrap">{appointmentStatusLabel(a.status, a.date)}</span> },
                  { header: t('animals.vetAppointments.report'), cell: (a) => notes(a.notes) },
                  { header: t('healthSpace.source'), cell: source },
                ]}
              />
            )}
          </Section>

          {view.breeding.length > 0 ? (
            <Section title={t('animals.breeding.title')}>
              <Table
                rows={view.breeding}
                columns={[
                  { header: t('animals.breeding.date'), cell: (r) => mono(fmtDate(r.date)) },
                  { header: t('animals.breeding.eventType'), cell: (r) => t(breedingEventKey(r.eventType, kind)) },
                  { header: t('animals.breeding.partnerName'), cell: (r) => r.partnerName },
                  {
                    header: t('animals.breeding.count'),
                    cell: (r) => (r.offspringCount == null ? null : t(`animals.breeding.counts.${breedingCounted(r.eventType)}`, { count: r.offspringCount })),
                  },
                  { header: t('animals.breeding.notes'), cell: (r) => notes(r.notes) },
                ]}
              />
            </Section>
          ) : null}

          <Section title={t('carnetPrint.contacts')} keepTogether>
            {view.contacts.length === 0 ? (
              <p className="carnet-empty">{t('carnetPrint.noContacts')}</p>
            ) : (
              <ul className="carnet-contacts">
                {view.contacts.map((c) => (
                  <li key={c.name}>
                    <strong>{c.name}</strong>
                    {c.locations.length > 0 && ` · ${c.locations.join(' / ')}`}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <p className="carnet-disclaimer">{t('carnetPrint.disclaimer')}</p>
        </article>
      </>
    );
  } else if (status === 'loading') {
    body = (
      <SkeletonGroup label={t('carnetPrint.loading')} className="grid gap-4">
        <div className="flex gap-3">
          <Skeleton width={160} height={44} />
          <Skeleton width={200} height={44} />
        </div>
        <Skeleton shape="block" height={420} />
      </SkeletonGroup>
    );
  } else {
    const message =
      status === 'premium'
        ? t('animals.carnet.premiumRequired')
        : status === 'notFound'
          ? t('animals.notFound')
          : t('carnetPrint.loadError');
    body = (
      <>
        <div className="mb-6">{backButton}</div>
        <p className="m-0 rounded-control bg-danger-soft px-4 py-3 font-medium text-ink shadow-[inset_3px_0_0_var(--danger)]" role="alert">
          {message}
        </p>
        {status === 'error' ? (
          <Button
            variant="secondary"
            className="mt-4"
            onClick={() => {
              setStatus('loading');
              setAttempt((n) => n + 1);
            }}
          >
            {t('common.retry')}
          </Button>
        ) : null}
      </>
    );
  }

  return (
    <div className="carnet-page cv-container">
      <style>{CARNET_CSS}</style>
      {body}
    </div>
  );
}
