'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { Animal } from '@/lib/api';
import type { AgendaItem, OverviewAnimal } from '@/lib/agenda';
import { lastWeight } from '@/lib/day';
import { animalDetailPath } from '@/lib/platform';
import { ageOf, commonName, formatAge, formatRelativeDays, formatWeight, latinName, type SpeciesSheet } from '@/lib/today';
import { daysBetween, dayInZone, formatDay, formatTime } from '@/lib/zoned-time';
import AnimalPhoto from '@/components/ui/AnimalPhoto';
import { AnimalCard, Button, Figure, TaskPill, buttonClasses, silhouetteKindOf } from '@/components/ui';

/** Au-delà, une ligne par animal : tout le monde tient à l'écran. */
const CARDS_MAX = 1;

interface Props {
  animals: Animal[];
  species: Record<number, SpeciesSheet | null>;
  overview: OverviewAnimal[] | null;
  /** Soins du jour, pour le compte de chacun ; `null` tant qu'ils ne sont pas lus. */
  items: AgendaItem[] | null;
  today: string;
  timeZone: string;
  /** Absent quand la limite gratuite est atteinte. */
  onAdd?: () => void;
}

/** Les animaux suivis, avec ce qui les attend. */
export function AnimalsPanel({ animals, species, overview, items, today, timeZone, onAdd }: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const compact = animals.length > CARDS_MAX;

  const visit = (info: OverviewAnimal | undefined) => {
    if (!info?.nextAppointment) return null;
    const day = dayInZone(info.nextAppointment.date, timeZone);
    const year = day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' as const };
    return `${formatDay(day, locale, { day: 'numeric', month: 'short', ...year })} ${formatTime(info.nextAppointment.date, locale, timeZone)}`;
  };
  const weight = (info: OverviewAnimal | undefined) => {
    const last = info ? lastWeight(info) : null;
    return last ? { value: formatWeight(last.weightKg, locale), when: formatRelativeDays(-daysBetween(last.day, today), locale) } : null;
  };

  return (
    <section aria-labelledby="animals-title" className="grid content-start gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 id="animals-title" className="m-0 font-display text-h3 text-ink">
          {t('today.animalsTitle')}
        </h2>
        <div className="-mx-3 flex flex-wrap gap-1">
          {onAdd ? (
            <Button variant="quiet" size="sm" className="min-h-11" onClick={onAdd}>
              {t('animals.addAnimal')}
            </Button>
          ) : null}
          <Link href="/mes-animaux/garde" className={buttonClasses({ variant: 'quiet', size: 'sm', className: 'min-h-11' })}>
            {t('careShare.entry')}
          </Link>
          {animals.length > 1 ? (
            <Link href="/mes-animaux/liste" className={buttonClasses({ variant: 'quiet', size: 'sm', className: 'min-h-11' })}>
              {t('today.allAnimals', { count: animals.length })}
            </Link>
          ) : null}
        </div>
      </div>

      {compact ? (
        <ul className="m-0 grid list-none rounded-card border border-line bg-surface p-0">
          {animals.map((animal) => {
            const sheet = species[animal.speciesId];
            const info = overview?.find(({ id }) => id === animal.id);
            const left = items?.filter((item) => item.animalId === animal.id && item.status === 'pending').length ?? 0;
            const nextVisit = visit(info);
            const kind = silhouetteKindOf(sheet?.group, sheet?.class, sheet?.profile?.category);
            return (
              <li key={animal.id} className="relative flex items-center gap-3 border-t border-line p-3 first:border-t-0 hover:bg-sunken">
                {animal.photos?.[0] ? (
                  <AnimalPhoto animalId={animal.id} src={animal.photos[0]} alt={t('today.photoAlt', { name: animal.name })} openLabel={t('animals.photo.viewFull', { name: animal.name })} unavailableLabel={t('animals.photo.unavailable')} fallbackKind={kind} compact className="size-16 shrink-0 rounded-control" />
                ) : (
                  <Figure ratio="1/1" fallbackKind={kind} className="size-14 shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <Link href={animalDetailPath(animal.id)} className="font-display text-h4 font-semibold text-ink no-underline after:absolute after:inset-0 after:content-['']">
                    {animal.name}
                  </Link>
                  <p className="m-0 truncate text-ui text-ink-2">{commonName(sheet, locale) ?? latinName(sheet, (animal as { speciesName?: string }).speciesName) ?? ''}</p>
                  {nextVisit ? <p className="m-0 text-ui text-ink-2">{t('care.animals.visit', { date: nextVisit })}</p> : null}
                </div>
                {items ? <span className="shrink-0 text-ui text-ink-2">{left > 0 ? t('care.day.left', { count: left }) : null}</span> : null}
              </li>
            );
          })}
        </ul>
      ) : (
        animals.map((animal) => {
          const sheet = species[animal.speciesId];
          const info = overview?.find(({ id }) => id === animal.id);
          const age = ageOf(animal.birthDate);
          const last = weight(info);
          const left = items?.filter((item) => item.animalId === animal.id && item.status === 'pending').length ?? 0;
          return (
            <AnimalCard
              key={animal.id}
              name={animal.name}
              latin={latinName(sheet, (animal as { speciesName?: string }).speciesName)}
              kind={silhouetteKindOf(sheet?.group, sheet?.class, sheet?.profile?.category)}
              personalPhoto={animal.photos?.[0] ? <AnimalPhoto animalId={animal.id} src={animal.photos[0]} alt={t('today.photoAlt', { name: animal.name })} openLabel={t('animals.photo.viewFull', { name: animal.name })} unavailableLabel={t('animals.photo.unavailable')} fallbackKind={silhouetteKindOf(sheet?.group, sheet?.class, sheet?.profile?.category)} editableCover className="aspect-[4/3]" /> : undefined}
              href={animalDetailPath(animal.id)}
              linkAs={Link}
              headingLevel={3}
              ratio="16/9"
              sizes="(min-width: 768px) 40vw, 100vw"
              status={items && left > 0 ? <TaskPill count={left} label={t('today.pillDue', { count: left })} /> : undefined}
              facts={[
                {
                  label: t('today.factWeight'),
                  value: last ? (
                    <>
                      {last.value}
                      <span className="font-sans text-ink-2"> · {last.when}</span>
                    </>
                  ) : info ? (
                    t('today.factNoWeight')
                  ) : (
                    '—'
                  ),
                },
                { label: t('today.factNextVisit'), value: info ? (visit(info) ?? t('today.factNoVisit')) : '—' },
                ...(age ? [{ label: t('today.factAge'), value: formatAge(age, locale) }] : []),
              ]}
            />
          );
        })
      )}
    </section>
  );
}
