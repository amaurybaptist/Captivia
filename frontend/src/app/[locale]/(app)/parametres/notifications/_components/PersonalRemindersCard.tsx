'use client';

import { useId, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';
import {
  personalReminders,
  putReminder,
  remainingSuggestions,
  removeReminder,
  reminderDraft,
  reminderKeyFrom,
  reminderNameError,
  reminderSchedule,
  type PersonalReminder,
  type ReminderNameError,
} from '@/lib/personal-reminders';
import { MAX_REMINDER_LABEL_LENGTH } from '@/lib/notification-preferences';
import { reminderLabelKey } from '@/lib/reminder-labels';
import type { ReminderSettings } from '@/lib/reminder-settings';
import { newRoutineDraft, routineDraftError, routineRhythm, type RoutineDraft } from '@/lib/routines';
import { dayInZone, formatDay } from '@/lib/zoned-time';
import { Button, Card, Field, Modal } from '@/components/ui';
import { RhythmFields } from '@/components/care/RoutineFields';

interface Props {
  settings: ReminderSettings;
  save: (patch: Partial<ReminderSettings>) => Promise<boolean>;
}

interface Editing {
  /** Rappel modifié ; `null` : ajout. */
  previous: PersonalReminder | null;
  name: string;
}

/** Rappels sans animal : une bouteille de gaz à changer, une lampe à remplacer, une mue à guetter. */
export function PersonalRemindersCard({ settings, save }: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const [editing, setEditing] = useState<Editing | null>(null);
  const label = (key: string) => {
    const known = reminderLabelKey(key);
    return known ? t(known) : key;
  };
  const today = dayInZone(new Date(), settings.timeZone);
  const reminders = personalReminders(settings).sort((a, b) => label(a.key).localeCompare(label(b.key), locale));
  const suggestions = remainingSuggestions(reminders);
  const rhythm = (draft: RoutineDraft) => {
    const text = routineRhythm(draft, t, locale, (day) => formatDay(day, locale, { day: 'numeric', month: 'long', year: 'numeric' }));
    return t('care.rhythm.at', { rhythm: text, time: draft.time });
  };

  return (
    <Card
      as="section"
      title={t('notifications.remindersTitle')}
      titleId="personal-title"
      actions={
        <Button variant="quiet" size="sm" className="-ml-3 max-w-none! min-h-11 sm:-mr-3 sm:ml-0" onClick={() => setEditing({ previous: null, name: '' })}>
          <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
          {t('notifications.addCustom')}
        </Button>
      }
    >
      <p className="m-0 mb-4 max-w-prose text-ui text-ink-2">{t('notifications.remindersIntro')}</p>
      {reminders.length > 0 ? (
        <ul className="m-0 grid list-none p-0">
          {reminders.map((reminder) => {
            const name = label(reminder.key);
            return (
              <li key={reminder.key} className="flex items-center gap-2 border-t border-line first:border-t-0">
                <label className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-start gap-3 py-3">
                  <input
                    type="checkbox"
                    checked={reminder.enabled}
                    onChange={() => void save(putReminder(settings, reminder.key, { ...reminder, enabled: !reminder.enabled }))}
                    className="mt-0.5 size-5 shrink-0"
                  />
                  <span className="min-w-0">
                    <span className="block font-medium wrap-anywhere text-ink">{name}</span>
                    <span className="block text-ui text-ink-2">
                      {reminder.enabled ? null : `${t('routines.paused')} · `}
                      {rhythm(reminderDraft(reminder.schedule, today))}
                    </span>
                  </span>
                </label>
                <Button
                  variant="quiet"
                  size="sm"
                  className="min-h-11"
                  aria-label={t('reminderSettings.personal.edit', { name })}
                  onClick={() => setEditing({ previous: reminder, name })}
                >
                  {t('common.edit')}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="m-0 text-ui text-ink">{t('notifications.emptyTitle')}</p>
      )}
      {suggestions.length > 0 ? (
        <div className="mt-5 grid gap-3 border-t border-line pt-5">
          <h3 className="m-0 text-ui font-semibold text-ink">{t('notifications.suggestedTypes')}</h3>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {suggestions.map((key) => (
              <li key={key}>
                <Button size="sm" variant="secondary" className="min-h-11" onClick={() => setEditing({ previous: null, name: label(key) })}>
                  <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
                  {label(key)}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {editing ? <ReminderDialog {...editing} settings={settings} save={save} today={today} labelOf={label} onClose={() => setEditing(null)} /> : null}
    </Card>
  );
}

function ReminderDialog({
  previous,
  name: initialName,
  settings,
  save,
  today,
  labelOf,
  onClose,
}: Props & Editing & { today: string; labelOf: (key: string) => string; onClose: () => void }) {
  const t = useTranslations();
  const ids = useId();
  const [name, setName] = useState(initialName);
  const [draft, setDraft] = useState<RoutineDraft>(() => (previous ? reminderDraft(previous.schedule, today) : newRoutineDraft(today)));
  const [checked, setChecked] = useState(false);
  const [nameError, setNameError] = useState<ReminderNameError | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const send = async (patch: Partial<ReminderSettings>) => {
    setBusy(true);
    setFailed(false);
    if (await save(patch)) onClose();
    else {
      setFailed(true);
      setBusy(false);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // Nom inchangé : le rappel garde son identifiant, même ancien.
    const key = previous && name.trim() === labelOf(previous.key) ? previous.key : reminderKeyFrom(name, labelOf);
    const invalid = reminderNameError(key, previous?.key ?? null, settings);
    setNameError(invalid);
    setChecked(true);
    if (invalid || routineDraftError(draft)) return;
    void send(putReminder(settings, previous?.key ?? null, { key, enabled: previous?.enabled ?? true, schedule: reminderSchedule(draft) }));
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      title={t(previous ? 'reminderSettings.personal.editTitle' : 'reminderSettings.personal.addTitle')}
      dismissible={!busy}
      closeOnOverlayClick={false}
    >
      <form onSubmit={submit} noValidate className="grid gap-4">
        <Field
          label={t('reminderSettings.personal.name')}
          required
          error={nameError ? t(`reminderSettings.personal.errors.${nameError}`) : undefined}
          id={`${ids}-name`}
        >
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setNameError(null);
            }}
            placeholder={t('notifications.addCustomPlaceholder')}
            autoComplete="off"
            maxLength={MAX_REMINDER_LABEL_LENGTH}
          />
        </Field>
        <RhythmFields
          draft={draft}
          onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))}
          error={checked ? routineDraftError(draft) : null}
          idPrefix={ids}
          singleDay
        />
        {failed ? (
          <p role="alert" className="m-0 text-ui font-medium text-danger">
            {t('reminderSettings.failed')}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
          {previous ? (
            <Button variant="quiet" className="mr-auto text-danger" disabled={busy} onClick={() => void send(removeReminder(settings, previous.key))}>
              {t('common.delete')}
            </Button>
          ) : null}
          {/* Sur téléphone, « Supprimer » prend la place : la croix de la fenêtre suffit pour renoncer. */}
          <Button variant="quiet" className={previous ? 'max-sm:hidden' : undefined} disabled={busy} onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={busy}>
            {t('common.save')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
