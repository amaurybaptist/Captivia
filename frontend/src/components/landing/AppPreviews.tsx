import { getTranslations } from 'next-intl/server';
import Alert from '@/components/ui/Alert';
import AnimalCard from '@/components/ui/AnimalCard';
import Badge, { IucnBadge } from '@/components/ui/Badge';
import { buttonClasses } from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import CareTimeline, { type CareStatus } from '@/components/ui/CareTimeline';
import Figure from '@/components/ui/Figure';
import { TaskPill } from '@/components/ui/Pills';
import SectionHeader from '@/components/ui/SectionHeader';
import Tip from '@/components/ui/Tip';
import { formatDimensions, formatNeed, sourceHost } from '@/components/habitat/studio/format';
import { PHOTOS, photoSources } from '@/content/photos';
import { startingDimensions } from '@/lib/habitat/studio/sizing';
import { getHabitatSpecies, habitatSpeciesName } from '@/lib/habitat/studio/species';
import { PreviewFrame } from './PreviewFrame';
import { WeightCurve } from './WeightCurve';
import {
  DOG_VACCINES,
  DOG_WEIGHTS,
  GECKO_LAST_WEIGHING_MONTHS,
  LAST_WEIGHING_DAYS,
  NEXT_VACCINE_DAYS,
  SAMPLE_DOG,
  SAMPLE_GECKO,
  SAMPLE_TIME_ZONE,
  TODAY_CARE,
  UPCOMING_CARE,
  relative,
  type SampleCare,
} from './sample';

/*
 * Aperçus d'écrans de l'app sur l'accueil : composés avec les vrais composants `ui/` (ceux du
 * tableau de bord, du carnet, de l'agenda et des fiches) et des données d'exemple. Les boutons
 * y sont dessinés, pas actifs (`<span>` aux classes de bouton) : l'aperçu est une illustration.
 */

type Props = { locale: string };

const drawnButton = buttonClasses({ variant: 'secondary', size: 'sm', className: 'text-center whitespace-normal!' });

async function loadSample(locale: string) {
  const t = await getTranslations({ locale, namespace: 'landing' });
  const statusLabels: Record<CareStatus, string> = {
    done: t('sample.status.done'),
    due: t('sample.status.due'),
    overdue: t('sample.status.overdue'),
    planned: t('sample.status.planned'),
    skipped: t('sample.status.skipped'),
  };
  const toItems = (care: SampleCare[]) =>
    care.map((c) => ({
      id: c.id,
      date: `2026-01-01T${c.time ?? '00:00'}:00Z`,
      dayLabel: relative(locale, c.day, 'day'),
      allDay: c.time === undefined,
      status: c.status,
      title: t(`sample.care.${c.care}Title`),
      detail: t(`sample.care.${c.care}Detail`),
      kind: t(`sample.kind.${c.kind}`),
      action: c.actionable ? <span className={drawnButton}>{t('sample.markDone')}</span> : undefined,
    }));
  return { t, statusLabels, toItems };
}

/** Écran « Aujourd'hui » (haut de page) : pastilles du jour, frise des soins. */
export async function TodayPreview({ locale, className }: Props & { className?: string }) {
  const { t, statusLabels, toItems } = await loadSample(locale);
  const due = TODAY_CARE.filter((c) => c.day === 0).length;
  const overdue = TODAY_CARE.filter((c) => c.status === 'overdue').length;
  const dueLabel = t('sample.dueToday', { count: due });
  const overdueLabel = t('sample.overdue', { count: overdue });

  return (
    <PreviewFrame
      className={className}
      note={t('tour.previewNote')}
      description={`${t('hero.previewCaption')} ${due} ${dueLabel}, ${overdue} ${overdueLabel}.`}
    >
      <div className="grid gap-4">
        <SectionHeader level={3} title={t('sample.today')} />
        <div className="flex flex-wrap gap-2">
          <TaskPill count={due} label={dueLabel} />
          <TaskPill count={overdue} tone="danger" label={overdueLabel} />
        </div>
        <CareTimeline
          label={t('sample.timelineLabel')}
          statusLabels={statusLabels}
          allDayLabel={t('sample.allDay')}
          items={toItems(TODAY_CARE)}
          locale={locale}
          timeZone={SAMPLE_TIME_ZONE}
          background="paper"
        />
      </div>
    </PreviewFrame>
  );
}

/** Carnet de santé de Moka : carte de l'animal, vaccins, courbe de poids. */
export async function HealthRecordPreview({ locale }: Props) {
  const { t } = await loadSample(locale);
  const dog = photoSources('dogRiver');
  const kg = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, style: 'unit', unit: 'kilogram' });
  const first = kg.format(DOG_WEIGHTS[0]);
  const last = kg.format(DOG_WEIGHTS[DOG_WEIGHTS.length - 1]);
  const weightLabel = t('sample.weightChart', { from: first, to: last });

  return (
    <PreviewFrame
      note={t('tour.previewNote')}
      description={`${t('tour.record.title')} ${weightLabel}.`}
      credits={[PHOTOS.dogRiver.credit]}
      deferred="min-h-[54rem] sm:min-h-[27.5rem]"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <AnimalCard
          name={SAMPLE_DOG}
          latin="Canis lupus familiaris"
          kind="mammal"
          headingLevel={4}
          photo={{ ...dog, alt: '', sizes: '(min-width: 1024px) 220px, 90vw', creditPlacement: 'external' }}
          status={<Badge tone="warn" dot>{t('sample.vaccineDueSoon')}</Badge>}
          facts={[
            { label: t('sample.lastWeighing'), value: `${last} · ${relative(locale, LAST_WEIGHING_DAYS, 'day', 'short')}` },
            { label: t('sample.nextVaccine'), value: relative(locale, NEXT_VACCINE_DAYS, 'day', 'short') },
          ]}
        />
        <div className="grid content-start gap-4">
          <Card title={t('sample.vaccinesTitle')} headingLevel={4} padding="sm">
            <ul className="m-0 grid list-none gap-2 p-0">
              {DOG_VACCINES.map((v) => (
                <li key={v.key} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-dotted border-line pb-2 last:border-0 last:pb-0">
                  <span className="text-ui text-ink">
                    {t(`sample.${v.key}`)}
                    <span className="block font-mono text-meta text-ink-2">{relative(locale, v.month, 'month')}</span>
                  </span>
                  <Badge tone={v.status === 'dueSoon' ? 'warn' : 'ok'}>
                    {t(v.status === 'dueSoon' ? 'sample.vaccineDueSoon' : 'sample.vaccineUpToDate')}
                  </Badge>
                </li>
              ))}
            </ul>
          </Card>
          <Card title={t('sample.weightTitle')} headingLevel={4} padding="sm" actions={<span className="font-mono text-meta text-ink-2">kg</span>}>
            <WeightCurve
              weights={DOG_WEIGHTS}
              from={relative(locale, -12, 'month')}
              to={relative(locale, LAST_WEIGHING_DAYS, 'day')}
              locale={locale}
              label={weightLabel}
            />
          </Card>
        </div>
      </div>
    </PreviewFrame>
  );
}

/** Agenda : alerte de pesée, frise des soins à venir. */
export async function RemindersPreview({ locale }: Props) {
  const [{ t, statusLabels, toItems }, today] = await Promise.all([loadSample(locale), getTranslations({ locale, namespace: 'today' })]);
  // Alerte telle que l'écran « Aujourd'hui » l'écrit : mêmes textes, même niveau.
  const alertTitle = today('alerts.weighingOld.title', { name: SAMPLE_GECKO, when: relative(locale, GECKO_LAST_WEIGHING_MONTHS, 'month') });
  return (
    <PreviewFrame
      note={t('tour.previewNote')}
      description={`${alertTitle}. ${t('tour.reminders.title')}`}
      deferred="min-h-[41rem] sm:min-h-[32rem]"
    >
      <div className="grid gap-4">
        <Alert severity="warning" title={alertTitle} action={<span className={drawnButton}>{today('openSheet', { name: SAMPLE_GECKO })}</span>}>
          {today('alerts.weighingOld.body')}
        </Alert>
        <Card title={t('sample.weekLabel')} headingLevel={4} padding="sm">
          <CareTimeline
            label={t('sample.weekLabel')}
            statusLabels={statusLabels}
            allDayLabel={t('sample.allDay')}
            items={toItems(UPCOMING_CARE)}
            locale={locale}
            timeZone={SAMPLE_TIME_ZONE}
          />
        </Card>
      </div>
    </PreviewFrame>
  );
}

/**
 * Fiche espèce du gecko léopard. Tailles et réglages viennent des données de l'atelier d'habitat,
 * sources comprises : l'accueil ne peut pas annoncer une autre température que l'app.
 */
export async function SpeciesPreview({ locale }: Props) {
  const [{ t }, th] = await Promise.all([loadSample(locale), getTranslations({ locale, namespace: 'habitatStudio' })]);
  const species = getHabitatSpecies('leopard')!;
  const { air } = species;
  const name = habitatSpeciesName(species, locale);
  const facts: [string, string | null][] = [
    [th('dimensions.useRecommended'), formatDimensions(locale, startingDimensions(species))],
    [th('conditions.basking'), formatNeed(locale, air?.baskingMin, air?.baskingMax, '°C')],
    [th('conditions.cool'), formatNeed(locale, air?.coolMin, air?.coolMax, '°C')],
    [th('conditions.humidity'), formatNeed(locale, air?.humidityMin, air?.humidityMax, '%')],
  ];
  const hosts = [...new Set(species.sources.map(sourceHost))];

  return (
    <PreviewFrame
      note={t('tour.previewNote')}
      description={`${name}, ${species.scientificName}. ${t('tour.species.title')}`}
      // Le catalogue note cette licence en français.
      credits={[{ ...PHOTOS.leopardGecko.credit, license: t('sample.publicDomain') }]}
      deferred="min-h-[39.5rem] sm:min-h-[25rem]"
    >
      <div className="grid gap-4">
        <SectionHeader level={3} title={name} latin={species.scientificName} authority="(Blyth, 1854)" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Figure {...photoSources('leopardGecko')} alt="" ratio="3/2" creditPlacement="external" fallbackKind="reptile" sizes="(min-width: 1024px) 260px, 90vw" />
          <dl className="m-0 grid content-start gap-1.5 text-ui">
            {facts.map(([label, value]) =>
              value ? (
                <div key={label} className="flex items-baseline justify-between gap-3 border-b border-dotted border-line pb-1.5">
                  <dt className="text-ink-2">{label}</dt>
                  <dd className="m-0 text-right font-mono text-meta text-ink">{value}</dd>
                </div>
              ) : null,
            )}
            <div className="flex items-center justify-between gap-3 pt-0.5">
              <dt className="text-ink-2">{t('sample.geckoStatus')}</dt>
              <dd className="m-0">
                <IucnBadge category="LC" label={t('sample.geckoLc')} />
              </dd>
            </div>
          </dl>
        </div>
        <Tip label={t('sample.geckoTipLabel')} source={`${th('conditions.sources')} ${hosts.join(' · ')}`}>
          {t('sample.geckoTip')}
        </Tip>
      </div>
    </PreviewFrame>
  );
}
