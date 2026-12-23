'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { api, type Animal, type ArchiveReason } from '@/lib/api';
import { cx } from '@/components/ui';
import { FormDialog } from './parts';
import { sectionErrorKey } from './sectionErrors';

const REASONS: ArchiveReason[] = ['deceased', 'rehomed', 'other'];

/** Range un animal hors du quotidien : décès, nouveau foyer, autre. Son carnet reste lisible. */
export default function ArchiveDialog({
  animal,
  token,
  onClose,
  onArchived,
}: {
  animal: Animal;
  token: string | null;
  onClose: () => void;
  onArchived: () => Promise<void> | void;
}) {
  const t = useTranslations();
  /** Déjà archivé : la fenêtre ne sert qu'à corriger le motif. */
  const correcting = !!animal.archivedAt;
  const [reason, setReason] = useState<ArchiveReason | null>(correcting ? (animal.archiveReason ?? null) : null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!token) return;
    if (!reason) {
      setError(t('animals.archive.reasonRequired'));
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await api.archiveAnimal(animal.id, reason, token);
    } catch (err) {
      console.error('Error archiving animal:', err);
      setError(t(sectionErrorKey(err, correcting ? 'animals.sectionErrors.saveFailed' : 'animals.archive.failed')));
      return;
    } finally {
      setSubmitting(false);
    }
    onClose();
    await onArchived();
  };

  return (
    <FormDialog
      open
      title={correcting ? t('animals.archive.changeReason') : t('animals.archive.title', { name: animal.name })}
      description={correcting ? undefined : t('animals.archive.text')}
      onClose={onClose}
      onSubmit={handleSubmit}
      submitting={submitting}
      error={error}
      submitLabel={correcting ? undefined : t('animals.archive.confirm')}
      ownErrors
    >
      <fieldset className="m-0 grid min-w-0 gap-2 border-0 p-0">
        <legend className="mb-1 p-0 text-ui font-medium text-ink">{t('animals.archive.reason')}</legend>
        {REASONS.map((option) => (
          <label
            key={option}
            className={cx(
              'flex min-h-11 cursor-pointer items-center gap-3 rounded-control border px-3 py-2 text-body transition-colors',
              reason === option ? 'border-accent bg-accent-soft text-ink' : 'border-line-field text-ink hover:bg-sunken',
            )}
          >
            <input
              type="radio"
              name="archive-reason"
              value={option}
              checked={reason === option}
              onChange={() => {
                setReason(option);
                setError('');
              }}
              className="size-4 shrink-0"
            />
            {t(`animals.archive.reasons.${option}`)}
          </label>
        ))}
      </fieldset>
      {reason === 'rehomed' ? <p className="m-0 text-ui text-ink-2">{t('animals.archive.handover', { export: t('animals.carnet.export'), add: t('animals.addAnimal') })}</p> : null}
    </FormDialog>
  );
}
