'use client';

import { useId, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { MoreHorizontal } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import type { AgendaItem } from '@/lib/agenda';
import { animalDetailPath } from '@/lib/platform';
import { formatTime } from '@/lib/zoned-time';
import { Button, buttonClasses, cx } from '@/components/ui';
import type { CareActions } from './useCareActions';

export interface CareRowProps {
  item: AgendaItem;
  timeZone: string;
  actions: CareActions;
  /** Délai de « Reporter », réglé par la personne. */
  snoozeMinutes: number;
  /** Nom de l'animal à écrire (plusieurs animaux, sans filtre). */
  showAnimal?: boolean;
  /** Sans case : soin d'un jour à venir, que l'on peut quand même noter depuis « Options ». */
  checkable?: boolean;
  /** Jour hors de portée de l'API (plus de 90 jours) : l'état se lit, il ne change plus. */
  locked?: boolean;
  onEdit?: (item: AgendaItem) => void;
  /** Un vaccin coché propose d'écrire l'injection au carnet. */
  onVaccine?: (item: AgendaItem) => void;
}

const DOT = (
  <span aria-hidden="true" className="text-ink-3">
    {' · '}
  </span>
);

/**
 * Une ligne de soin : une grande case (toute la ligne se touche), l'heure, l'animal, et les autres
 * choix repliés derrière « Options ». Le statut est toujours écrit, jamais porté par la couleur seule.
 */
export function CareRow({
  item,
  timeZone,
  actions,
  snoozeMinutes,
  showAnimal = false,
  checkable = true,
  locked = false,
  onEdit,
  onVaccine,
}: CareRowProps) {
  const t = useTranslations();
  const locale = useLocale();
  const panelId = useId();
  const [open, setOpen] = useState(false);

  const pending = item.status === 'pending';
  const done = item.status === 'done';
  const appointment = item.type === 'vet_appointment';
  const vaccination = item.type === 'vaccination';

  // Le bouton touché disparaît avec le panneau : le focus revient d'abord à celui qui l'a ouvert (et
  // une fenêtre ouverte ensuite l'y rendra).
  const opener = useRef<HTMLButtonElement>(null);
  const close = (run: () => void) => () => {
    opener.current?.focus({ preventScroll: true });
    setOpen(false);
    run();
  };
  const toggle = () => {
    if (vaccination && pending && onVaccine) onVaccine(item);
    else void actions.mark([item], done ? 'pending' : 'done');
  };

  const state = done && item.sitter ? (
    <span className="font-medium text-ok">{t('care.row.bySitter', { time: formatTime(item.sitter.at, locale, timeZone) })}</span>
  ) : !pending ? (
    <span className={cx('font-medium', done ? 'text-ok' : 'text-ink-2')}>{t(`agenda.status.${item.status}`)}</span>
  ) : item.snoozedUntil ? (
    <span className="font-medium text-info">{t('care.row.snoozed', { time: formatTime(item.snoozedUntil, locale, timeZone) })}</span>
  ) : item.late ? (
    <span className="font-medium text-warn">{t('care.row.late')}</span>
  ) : null;

  const parts = [
    <span key="time" className="font-mono">
      {item.allDay ? t('today.allDayShort') : formatTime(item.date, locale, timeZone)}
    </span>,
    showAnimal && item.animalName ? <span key="animal">{item.animalName}</span> : null,
    appointment || vaccination ? <span key="type">{t(`agenda.types.${item.type}`)}</span> : null,
    item.detail ? <span key="detail">{item.detail}</span> : null,
    state ? <span key="state">{state}</span> : null,
  ].filter(Boolean);

  const text = (
    <span className="min-w-0 flex-1 py-2">
      <span
        className={cx(
          'block leading-6 font-medium wrap-anywhere text-ink',
          done && 'text-ink-2',
          (item.status === 'skipped' || item.status === 'cancelled') && 'text-ink-2 line-through decoration-1',
        )}
      >
        {item.title}
      </span>
      <span className="block text-ui text-ink-2">
        {parts.map((part, index) => (
          <span key={index}>
            {index > 0 ? DOT : null}
            {part}
          </span>
        ))}
      </span>
    </span>
  );

  return (
    <li data-care={item.id} data-status={item.status} className="scroll-mt-24 border-t border-line first:border-t-0">
      <div className="flex items-start gap-1">
        {checkable ? (
          <label className="-ml-2 flex min-h-14 min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-control pl-2 transition-colors hover:bg-sunken">
            <span className="relative mt-3 inline-flex size-7 shrink-0">
              <input
                type="checkbox"
                checked={done}
                onChange={toggle}
                className="peer size-7 appearance-none rounded-control border-2 border-line-field bg-surface transition-colors checked:border-accent checked:bg-accent"
              />
              <svg
                viewBox="0 0 28 28"
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 text-on-accent opacity-0 peer-checked:opacity-100"
              >
                <path d="m7.5 14.5 4.5 4.5 8.5-9.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            {text}
          </label>
        ) : (
          <div className="flex min-h-14 min-w-0 flex-1 items-start">{text}</div>
        )}
        <Button
          ref={opener}
          variant="quiet"
          className="-mr-3 mt-1 min-w-11 px-0 text-ink-2"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={t('care.row.options', { title: item.title })}
          title={t('care.row.optionsShort')}
          onClick={() => setOpen((value) => !value)}
        >
          <MoreHorizontal size={20} strokeWidth={1.75} aria-hidden="true" />
        </Button>
      </div>
      <div id={panelId} hidden={!open} className={cx('pb-3', checkable && 'pl-10')}>
        {open ? (
          <div className="flex flex-wrap gap-2">
            {locked ? null : pending && !checkable ? (
              <Button
                size="sm"
                variant="secondary"
                className="min-h-11"
                onClick={close(() => (vaccination && onVaccine ? onVaccine(item) : void actions.mark([item], 'done')))}
              >
                {t('care.row.markDone')}
              </Button>
            ) : null}
            {pending && checkable && !appointment ? (
              <Button size="sm" variant="secondary" className="min-h-11" onClick={close(() => void actions.snooze(item, snoozeMinutes))}>
                {t('care.row.snooze', { minutes: snoozeMinutes })}
              </Button>
            ) : null}
            {locked ? null : pending ? (
              <Button size="sm" variant="secondary" className="min-h-11" onClick={close(() => void actions.mark([item], 'skipped'))}>
                {t(appointment ? 'care.row.cancelAppointment' : 'care.row.skip')}
              </Button>
            ) : (
              <Button size="sm" variant="secondary" className="min-h-11" onClick={close(() => void actions.mark([item], 'pending'))}>
                {t('care.row.restore')}
              </Button>
            )}
            {item.type === 'reminder' ? (
              <Link href="/parametres/notifications" className={buttonClasses({ variant: 'quiet', size: 'sm', className: 'min-h-11' })}>
                {t('common.edit')}
              </Link>
            ) : onEdit ? (
              <Button size="sm" variant="quiet" className="min-h-11" onClick={close(() => onEdit(item))}>
                {t('common.edit')}
              </Button>
            ) : null}
            {item.animalId ? (
              <Link href={animalDetailPath(item.animalId)} className={buttonClasses({ variant: 'quiet', size: 'sm', className: 'min-h-11' })}>
                {t('today.openSheet', { name: item.animalName ?? '' })}
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}
