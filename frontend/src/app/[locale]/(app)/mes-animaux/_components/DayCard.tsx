'use client';

import { useEffect, useRef } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Check, Plus } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import type { Animal } from '@/lib/api';
import type { AgendaItem } from '@/lib/agenda';
import { careGroups, dayProgress } from '@/lib/day';
import { placeOf, type Place } from '@/lib/place';
import { animalDetailPath } from '@/lib/platform';
import type { SpeciesSheet } from '@/lib/today';
import { formatDay, formatTime, shiftDay } from '@/lib/zoned-time';
import AnimalPhoto from '@/components/ui/AnimalPhoto';
import { Alert, Button, PlaceScene, Skeleton, SkeletonGroup, buttonClasses, silhouetteKindOf } from '@/components/ui';
import { CareRow, type CareRowProps } from '@/components/care/CareRow';

interface Props extends Pick<CareRowProps, 'actions' | 'snoozeMinutes' | 'onEdit' | 'onVaccine'> {
  status: 'loading' | 'ready' | 'error';
  items: AgendaItem[];
  animals: Animal[];
  species: Record<number, SpeciesSheet | null>;
  /** Premier soin après aujourd'hui, pour savoir quand revenir. */
  next: AgendaItem | null;
  today: string;
  timeZone: string;
  onAdd: () => void;
  onRetry: () => void;
}

/**
 * Les soins du jour, animal par animal. En grand : celui qui attend un geste, devant sa photo ou
 * l'endroit où il vit, avec un seul soin mis en avant. Les autres suivent, chacun sur sa teinte.
 */
export function DayCard({ status, items, animals, species, next, today, timeZone, onAdd, onRetry, ...row }: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const { total, settled, left, complete } = dayProgress(items);
  const { lead, groups } = careGroups(items);
  const section = useRef<HTMLElement>(null);
  const leadId = lead?.id;
  const previousLead = useRef(leadId);

  // Le soin coché cède sa place : sans cela, le clavier et la lecture d'écran repartiraient du haut.
  useEffect(() => {
    const had = previousLead.current;
    previousLead.current = leadId;
    if (!had || had === leadId || document.activeElement !== document.body) return;
    (section.current?.querySelector<HTMLElement>('[data-lead] input') ?? section.current)?.focus({ preventScroll: true });
  }, [leadId]);

  const nextText = next
    ? t(next.allDay ? 'care.day.nextAllDay' : 'care.day.next', {
        day: next.day === shiftDay(today, 1) ? t('care.day.tomorrow') : formatDay(next.day, locale, { weekday: 'long', day: 'numeric', month: 'long' }),
        time: next.allDay ? '' : formatTime(next.date, locale, timeZone),
        title: next.title,
      })
    : null;

  const find = (id: string | null | undefined) => animals.find((animal) => animal.id === id);
  const placeFor = (animal: Animal | undefined): Place => {
    const sheet = animal ? species[animal.speciesId] : null;
    return placeOf(silhouetteKindOf(sheet?.group, sheet?.class, sheet?.profile?.category));
  };

  const [first, ...others] = groups;
  // Rien de prévu, ou un soin sans animal : le premier animal reste à l'image.
  const hero = find(first?.animalId) ?? animals[0];
  const name = first ? (find(first.animalId)?.name ?? first.animalName) : hero?.name;

  return (
    <section ref={section} id="day" tabIndex={-1} aria-labelledby="day-title" className="grid scroll-mt-24 gap-3 focus:outline-none">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 id="day-title" className="sr-only">
          {t('care.day.title')}
        </h2>
        <p aria-live="polite" className="m-0 text-body text-ink-2">
          {status === 'ready' && total > 0 ? (
            <>
              <span className="font-semibold text-ink">{t('care.day.left', { count: left })}</span>
              <span aria-label={t('care.day.progressLabel', { done: settled, total })} role="img">
                {' · '}
                {settled} / {total}
              </span>
            </>
          ) : null}
        </p>
        {status === 'ready' ? (
          <Button variant="quiet" size="sm" className="-mr-3 max-w-none! min-h-11" onClick={onAdd}>
            <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
            {t('care.add')}
          </Button>
        ) : null}
      </div>

      <article data-place={placeFor(hero)} className="cv-bleed overflow-hidden rounded-card bg-tint">
        {hero?.photos?.[0] ? (
          <AnimalPhoto
            animalId={hero.id}
            editableCover
            src={hero.photos[0]}
            alt={t('today.photoAlt', { name: hero.name })}
            openLabel={t('animals.photo.viewFull', { name: hero.name })}
            unavailableLabel={t('animals.photo.unavailable')}
            className="aspect-[4/3] sm:aspect-[3/2]"
            fallback={<PlaceScene place={placeFor(hero)} className="size-full" />}
            priority
          />
        ) : <PlaceScene place={placeFor(hero)} className="aspect-[8/5] sm:aspect-[2/1]" />}
        <div className="grid gap-4 px-4 pt-4 pb-2 sm:px-6 sm:pt-5 sm:pb-4">
          {hero && name ? (
            <h3 className="m-0 font-sans text-body font-semibold tracking-normal">
              {first?.animalId || !first ? (
                <Link href={animalDetailPath(hero.id)} className="cv-hit text-ink no-underline hover:underline">
                  {name}
                </Link>
              ) : (
                name
              )}
            </h3>
          ) : null}
          {status === 'loading' ? (
            <SkeletonGroup label={t('agenda.loading')} className="grid gap-4 pb-3">
              <Skeleton width="70%" height={36} />
              <Skeleton width="100%" height={48} />
            </SkeletonGroup>
          ) : status === 'error' ? (
            <Alert
              severity="warning"
              title={t('care.day.error')}
              action={
                <Button variant="secondary" size="sm" className="min-h-11" onClick={onRetry}>
                  {t('common.retry')}
                </Button>
              }
            />
          ) : total === 0 ? (
            <div className="grid justify-items-start gap-2 pb-3">
              <p className="m-0 font-display text-h2 font-semibold tracking-[-0.018em] text-ink">{t(next ? 'care.day.free' : 'care.day.empty')}</p>
              <p className="m-0 max-w-prose text-body text-ink-2">{nextText ?? t('care.day.emptyHint')}</p>
              <div className="mt-2">
                {next ? (
                  <Link href="/agenda" className={buttonClasses({ variant: 'secondary', className: 'bg-transparent' })}>
                    {t('today.fullAgenda')}
                  </Link>
                ) : (
                  <Button onClick={onAdd}>{t('care.day.emptyAction')}</Button>
                )}
              </div>
            </div>
          ) : (
            <>
              {complete ? (
                <div className="flex items-start gap-3">
                  <span className="mt-1.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent motion-safe:animate-[cv-rise_240ms_cubic-bezier(0.2,0.6,0.2,1)]">
                    <Check size={18} strokeWidth={2.5} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="m-0 font-display text-h2 font-semibold tracking-[-0.018em] text-ink">{t('care.day.complete')}</p>
                    {nextText ? <p className="m-0 mt-1 text-body text-ink-2">{nextText}</p> : null}
                  </div>
                </div>
              ) : null}
              <ul className="m-0 grid list-none p-0">
                {first?.items.map((item) => (
                  <CareRow key={item.id} item={item} lead={item.id === lead?.id} timeZone={timeZone} {...row} />
                ))}
              </ul>
            </>
          )}
        </div>
      </article>

      {status === 'ready'
        ? others.map((group) => {
            const animal = find(group.animalId);
            const place = placeFor(animal);
            return (
              <article
                key={group.animalId ?? 'none'}
                data-place={place}
                className="grid grid-cols-[5.5rem_minmax(0,1fr)] overflow-hidden rounded-card bg-tint sm:grid-cols-[9rem_minmax(0,1fr)]"
              >
                {animal?.photos?.[0] ? (
                  <AnimalPhoto
                    animalId={animal.id}
                    src={animal.photos[0]}
                    alt={t('today.photoAlt', { name: animal.name })}
                    openLabel={t('animals.photo.viewFull', { name: animal.name })}
                    unavailableLabel={t('animals.photo.unavailable')}
                    fallback={<PlaceScene place={place} sizes="144px" className="size-full" thumb />}
                    compact
                  />
                ) : <PlaceScene place={place} sizes="144px" thumb />}
                <div className="min-w-0 px-4 pt-3 pb-1">
                  {group.animalName ? (
                    <h3 className="m-0 font-display text-h4 font-semibold text-ink">
                      {animal ? (
                        <Link href={animalDetailPath(animal.id)} className="cv-hit text-ink no-underline hover:underline">
                          {animal.name}
                        </Link>
                      ) : (
                        group.animalName
                      )}
                    </h3>
                  ) : null}
                  <ul className="m-0 grid list-none p-0">
                    {group.items.map((item) => (
                      <CareRow key={item.id} item={item} timeZone={timeZone} {...row} />
                    ))}
                  </ul>
                </div>
              </article>
            );
          })
        : null}
    </section>
  );
}
