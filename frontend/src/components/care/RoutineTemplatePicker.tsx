'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { api, ApiError, type SpeciesRoutineTemplate } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { draftFromRoutine, routineRhythm, routineSchedule, routineTypeKey } from '@/lib/routines';
import { dayInZone, deviceTimeZone, formatDay } from '@/lib/zoned-time';
import { Button, cx } from '@/components/ui';

interface Props {
  animalId: string;
  token: string;
  templates: SpeciesRoutineTemplate[];
  /** Texte du bouton qui referme sans rien ajouter. */
  closeLabel: string;
  onAdded?: (count: number) => void;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
}

/**
 * Soins conseillés pour une espèce : à cocher, avec leur heure, ajoutés d'un coup. Si un envoi échoue
 * en route, un nouvel essai n'ajoute que ce qui manque.
 */
export function RoutineTemplatePicker({ animalId, token, templates, closeLabel, onAdded, onClose, onBusyChange }: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const today = dayInZone(new Date(), deviceTimeZone() ?? 'UTC');
  const [checked, setChecked] = useState<Set<string>>(() => new Set(templates.map(({ id }) => id)));
  const [times, setTimes] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const saved = useRef(new Set<string>());

  useEffect(() => onBusyChange(adding), [adding, onBusyChange]);

  const toggle = (id: string) =>
    setChecked((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const add = async () => {
    if (adding) return;
    const selected = templates.filter(({ id }) => checked.has(id));
    if (selected.length === 0) {
      onClose();
      return;
    }
    setAdding(true);
    setError('');
    try {
      for (const template of selected) {
        if (saved.current.has(template.id)) continue;
        const draft = draftFromRoutine(template, today);
        await api.createRoutine(
          animalId,
          {
            type: template.type,
            frequency: draft.frequency,
            schedule: routineSchedule({ ...draft, time: times[template.id] || draft.time }, template),
            name: template.name || undefined,
            active: true,
          },
          token,
        );
        saved.current.add(template.id);
      }
      onAdded?.(selected.length);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setError(t(errorKey(err, { fallback: 'onboarding.careFailed' })));
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="grid gap-4">
      <fieldset className="m-0 grid gap-2 border-0 p-0" disabled={adding}>
        <legend className="sr-only">{t('animals.routineTemplates.title')}</legend>
        {templates.map((template) => {
          const draft = draftFromRoutine(template, today);
          const typeKey = routineTypeKey(template.type);
          const type = typeKey ? t(typeKey) : template.type;
          const title = template.name || type;
          const on = checked.has(template.id);
          return (
            <div
              key={template.id}
              className={cx(
                'flex items-center gap-2 rounded-control border pr-3 transition-colors',
                on ? 'border-accent bg-accent-soft' : 'border-line',
              )}
            >
              <label className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-start gap-3 py-3 pl-3">
                <input type="checkbox" checked={on} onChange={() => toggle(template.id)} className="mt-0.5 size-5 shrink-0" />
                <span className="grid min-w-0 gap-0.5">
                  <span className="font-medium wrap-anywhere text-ink">{title}</span>
                  <span className="text-ui text-ink-2">
                    {routineRhythm(draft, t, locale, (day) => formatDay(day, locale, { day: 'numeric', month: 'long' }))}
                  </span>
                </span>
              </label>
              {on && draft.frequency !== 'custom' ? (
                <input
                  type="time"
                  aria-label={t('onboarding.careTime', { title })}
                  value={times[template.id] ?? draft.time}
                  onChange={(event) => setTimes((previous) => ({ ...previous, [template.id]: event.target.value }))}
                  className="min-h-11 w-30 shrink-0 rounded-control border border-line-field bg-surface px-2 font-mono text-ui text-ink"
                />
              ) : null}
            </div>
          );
        })}
      </fieldset>
      <p className="m-0 font-mono text-meta text-ink-2" aria-live="polite">
        {t('onboarding.careCount', { checked: checked.size, total: templates.length })}
      </p>
      {error ? (
        <p role="alert" className="m-0 text-ui font-medium text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => void add()} loading={adding} disabled={checked.size === 0}>
          {t('animals.routineTemplates.addSelected')}
        </Button>
        <Button variant="secondary" onClick={onClose} disabled={adding}>
          {closeLabel}
        </Button>
      </div>
    </div>
  );
}
