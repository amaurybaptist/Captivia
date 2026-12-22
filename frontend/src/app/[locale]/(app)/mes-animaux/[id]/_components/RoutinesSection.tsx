'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { History, Pause, Play } from 'lucide-react';
import { api, type Animal, type SpeciesRoutineTemplate } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { localDayKey } from '@/lib/dates';
import {
  draftFromRoutine,
  newRoutineDraft,
  routineDraftError,
  routineRhythm,
  routineSchedule,
  routineTypeKey,
  type RoutineDraft,
} from '@/lib/routines';
import { formatDay } from '@/lib/zoned-time';
import { RoutineFields } from '@/components/care/RoutineFields';
import { RoutineTemplatePicker } from '@/components/care/RoutineTemplatePicker';
import { Badge, Button, Card, EmptyState, Modal } from '@/components/ui';
import { ConfirmDelete, DeleteAction, EditAction, FormDialog, IconAction, Mono, RecordItem, RecordList, SectionError, SectionLoading } from './parts';

import type { Routine, HistoryEntry } from './types';

interface Props {
  animal: Animal;
  token: string | null;
  routines: Routine[];
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

interface Editing {
  /** `null` : ajout. */
  routine: Routine | null;
  draft: RoutineDraft;
}

const sameCare = (a: { type: string; name?: string | null }, b: { type: string; name?: string | null }) =>
  a.type === b.type && (a.name ?? '') === (b.name ?? '');

export default function RoutinesSection({ animal, token, routines, onRefresh, onToast }: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [toDelete, setToDelete] = useState<Routine | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [templates, setTemplates] = useState<SpeciesRoutineTemplate[]>([]);
  const [showTemplates, setShowTemplates] = useState(false);
  const [addingTemplates, setAddingTemplates] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState('');

  const animalId = animal.id;
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    // Sans modèle pour l'espèce (ou en cas d'échec), l'entrée n'est pas proposée.
    api
      .getRoutineTemplates(animalId, token, locale)
      .then((list) => {
        if (!cancelled) setTemplates(list);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [animalId, token, locale]);
  const suggestions = useMemo(() => templates.filter((template) => !routines.some((routine) => sameCare(routine, template))), [templates, routines]);

  const typeName = (type: string) => {
    const key = routineTypeKey(type);
    return key ? t(key) : type;
  };
  const titleOf = (routine: { name?: string | null; type: string }) => routine.name || typeName(routine.type);

  const openForm = (routine: Routine | null) => {
    const today = localDayKey(new Date());
    setChecked(false);
    setFormError('');
    setEditing({ routine, draft: routine ? draftFromRoutine(routine, today) : newRoutineDraft(today) });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editing) return;
    const { routine, draft } = editing;
    setChecked(true);
    if (routineDraftError(draft)) return;
    setFormError('');
    setSaving(true);
    const name = draft.name.trim();
    const data = {
      // Nom vidé en modification : effacé (null) ; omis à la création.
      name: name || (routine ? null : undefined),
      type: draft.type,
      frequency: draft.frequency,
      schedule: routineSchedule(draft, routine ?? undefined),
    };
    try {
      if (routine) await api.updateRoutine(animalId, routine.id, data, token);
      else await api.createRoutine(animalId, { ...data, active: true }, token);
      setEditing(null);
      await onRefresh();
      onToast(t(routine ? 'care.saved.updated' : 'care.saved.created', { title: titleOf({ name, type: draft.type }) }));
    } catch (err) {
      setFormError(t(errorKey(err, { fallback: routine ? 'animals.errorUpdatingRoutine' : 'animals.errorCreatingRoutine' })));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!token || !toDelete) return;
    setDeleting(true);
    try {
      await api.deleteRoutine(animalId, toDelete.id, token);
      await onRefresh();
      onToast(t('care.saved.deleted', { title: titleOf(toDelete) }));
    } catch (err) {
      onToast(t(errorKey(err, { fallback: 'care.form.errors.failed' })));
    } finally {
      setToDelete(null);
      setDeleting(false);
    }
  };

  const toggleActive = async (routine: Routine) => {
    if (!token) return;
    try {
      await api.updateRoutine(animalId, routine.id, { active: !routine.active }, token);
      await onRefresh();
      onToast(t(routine.active ? 'routines.pausedToast' : 'routines.resumedToast', { title: titleOf(routine) }));
    } catch (err) {
      onToast(t(errorKey(err, { fallback: 'animals.errorUpdatingRoutine' })));
    }
  };

  const openHistory = async () => {
    setShowHistoryModal(true);
    if (!token) return;
    setIsLoadingHistory(true);
    setHistoryError('');
    try {
      const entries = await api.getAnimalHistory(animalId, token);
      setHistory(Array.isArray(entries) ? entries : []);
    } catch {
      setHistoryError(t('animals.errorLoadingHistory'));
    } finally {
      setIsLoadingHistory(false);
    }
  };

  const historyDate = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const dayText = (day: string) => formatDay(day, locale, { day: 'numeric', month: 'long', year: 'numeric' });
  const templatesButton = (primary: boolean) => (
    <Button variant={primary ? 'primary' : 'quiet'} size="sm" className="min-h-11" onClick={() => setShowTemplates(true)}>
      {t('animals.routineTemplates.templates')}
    </Button>
  );

  return (
    <>
      <Card
        as="section"
        id="soins"
        title={t('routines.title')}
        titleId="routines-title"
        actions={
          routines.length > 0 ? (
            <>
              {suggestions.length > 0 ? templatesButton(false) : null}
              <Button variant="quiet" size="sm" className="min-h-11" onClick={() => openForm(null)}>
                {t('routines.addRoutine')}
              </Button>
            </>
          ) : undefined
        }
        className="scroll-mt-20"
      >
        {routines.length === 0 ? (
          <EmptyState
            title={t('animals.noRoutines')}
            benefit={t('animals.sheet.routinesBenefit')}
            action={
              <div className="flex flex-wrap gap-2">
                {suggestions.length > 0 ? templatesButton(true) : null}
                <Button size="sm" className="min-h-11" variant={suggestions.length > 0 ? 'secondary' : 'primary'} onClick={() => openForm(null)}>
                  {t('animals.createRoutine')}
                </Button>
              </div>
            }
          />
        ) : (
          <RecordList>
            {routines.map((routine) => {
              const draft = draftFromRoutine(routine, localDayKey(new Date()));
              const title = titleOf(routine);
              return (
                <RecordItem
                  key={routine.id}
                  muted={!routine.active}
                  title={title}
                  badges={
                    <Badge tone={routine.active ? 'ok' : 'neutral'} dot={routine.active}>
                      {routine.active ? t('routines.active') : t('routines.paused')}
                    </Badge>
                  }
                  meta={
                    <>
                      {routine.name ? `${typeName(routine.type)} · ` : null}
                      {routineRhythm(draft, t, locale, dayText)}
                      {draft.frequency === 'custom' ? null : (
                        <>
                          {' · '}
                          <Mono>{draft.time}</Mono>
                        </>
                      )}
                    </>
                  }
                  actions={
                    <>
                      <IconAction
                        icon={routine.active ? Pause : Play}
                        label={t(routine.active ? 'routines.pauseNamed' : 'routines.resumeNamed', { title })}
                        onClick={() => void toggleActive(routine)}
                      />
                      <EditAction label={t('routines.editNamed', { title })} onClick={() => openForm(routine)} />
                      <DeleteAction label={t('routines.deleteNamed', { title })} onClick={() => setToDelete(routine)} />
                    </>
                  }
                />
              );
            })}
          </RecordList>
        )}

        <div className="mt-4 border-t border-line pt-3">
          <Button variant="quiet" size="sm" className="min-h-11" iconStart={<History size={16} strokeWidth={1.75} />} onClick={() => void openHistory()}>
            {t('animals.viewHistory')}
          </Button>
        </div>
      </Card>

      <FormDialog
        open={editing !== null}
        title={editing?.routine ? t('routines.editRoutine') : t('routines.addRoutine')}
        onClose={() => setEditing(null)}
        onSubmit={handleSave}
        submitting={saving}
        error={formError}
      >
        {editing ? (
          <RoutineFields
            draft={editing.draft}
            onChange={(patch) => setEditing((current) => (current ? { ...current, draft: { ...current.draft, ...patch } } : current))}
            error={checked ? routineDraftError(editing.draft) : null}
            idPrefix="routine"
          />
        ) : null}
      </FormDialog>

      <Modal
        open={showTemplates}
        onClose={() => setShowTemplates(false)}
        title={t('animals.routineTemplates.title')}
        dismissible={!addingTemplates}
        closeOnOverlayClick={false}
      >
        {showTemplates && token ? (
          <RoutineTemplatePicker
            animalId={animalId}
            token={token}
            templates={suggestions}
            closeLabel={t('common.cancel')}
            onAdded={(count) => {
              void onRefresh();
              onToast(t('today.routinesAdded', { count }));
            }}
            onClose={() => setShowTemplates(false)}
            onBusyChange={setAddingTemplates}
          />
        ) : null}
      </Modal>

      <ConfirmDelete
        open={toDelete !== null}
        title={t('routines.deleteRoutine')}
        message={t('care.form.deleteConfirm.routine')}
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setToDelete(null)}
      />

      <Modal open={showHistoryModal} onClose={() => setShowHistoryModal(false)} title={t('animals.history')} size="xl">
        {isLoadingHistory ? (
          <SectionLoading rows={3} />
        ) : historyError ? (
          <SectionError message={historyError} />
        ) : history.length === 0 ? (
          <p className="m-0 text-body text-ink-2">{t('animals.noHistory')}</p>
        ) : (
          <ol className="m-0 grid list-none divide-y divide-line p-0">
            {history.map((entry) => (
              <li key={entry.id} className="grid gap-0.5 py-3 first:pt-0">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-medium text-ink">{typeName(entry.type)}</span>
                  <time dateTime={entry.doneAt} className="font-mono text-meta text-ink-2">
                    {historyDate.format(new Date(entry.doneAt))}
                  </time>
                </div>
                {entry.note ? <p className="m-0 text-ui text-ink-2">{entry.note}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </Modal>
    </>
  );
}
