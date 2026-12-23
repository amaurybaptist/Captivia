'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Archive, Download } from 'lucide-react';
import { api, type Animal } from '@/lib/api';
import { Button } from '@/components/ui';
import { downloadCarnetData } from './CarnetExportSection';
import { ConfirmDelete } from './parts';
import { sectionErrorKey } from './sectionErrors';
import type { AnimalSheet } from './useAnimalSheet';

/** Ce que la suppression emporte, compté sur la fiche (une rubrique non lue n'est pas chiffrée). */
const COUNTED = ['routines', 'medications', 'vaccinations', 'measurements', 'appointments', 'healthRecords', 'breeding'] as const;

/**
 * Suppression définitive d'un animal : nommé, avec ce qui disparaît, et les deux issues qui évitent
 * de le regretter (télécharger le carnet, archiver). Un échec se dit ici, la fiche reste ouverte.
 */
export default function DeleteAnimalDialog({
  animal,
  token,
  sheet,
  onClose,
  onArchiveInstead,
  onDeleted,
}: {
  animal: Animal;
  token: string | null;
  sheet: AnimalSheet;
  onClose: () => void;
  /** Absent pour un animal déjà archivé. */
  onArchiveInstead?: () => void;
  onDeleted: () => void;
}) {
  const t = useTranslations();
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const lost = COUNTED.flatMap((key) => {
    const { items, status } = sheet[key];
    return status === 'ready' && items.length > 0 ? [t(`animals.remove.counts.${key}`, { count: items.length })] : [];
  });

  const confirm = async () => {
    if (!token) return;
    setBusy(true);
    setError('');
    try {
      await api.deleteAnimal(animal.id, token);
    } catch (err) {
      console.error('Error deleting animal:', err);
      setError(t(sectionErrorKey(err, 'animals.errorDeleting')));
      setBusy(false);
      return;
    }
    onDeleted();
  };

  const exportFirst = async () => {
    if (!token) return;
    setExporting(true);
    setError('');
    try {
      await downloadCarnetData(animal, token);
    } catch (err) {
      console.error('Error exporting carnet:', err);
      setError(t('animals.carnet.exportError'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <ConfirmDelete
      open
      title={t('animals.remove.title', { name: animal.name })}
      message={t('animals.remove.text')}
      busy={busy}
      error={error}
      confirmLabel={t('animals.remove.confirm')}
      onConfirm={() => void confirm()}
      onCancel={onClose}
    >
      {lost.length > 0 ? (
        <ul className="m-0 grid gap-1 pl-5 text-ui text-ink">
          {lost.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
      <div className="grid justify-items-start gap-1 border-t border-line pt-3">
        <p className="m-0 text-ui text-ink-2">{t(onArchiveInstead ? 'animals.remove.instead' : 'animals.remove.exportFirst')}</p>
        {onArchiveInstead ? (
          <Button variant="quiet" size="sm" onClick={onArchiveInstead} disabled={busy} iconStart={<Archive size={16} strokeWidth={1.75} />}>
            {t('animals.archive.action')}
          </Button>
        ) : null}
        <Button variant="quiet" size="sm" onClick={() => void exportFirst()} loading={exporting} disabled={busy} iconStart={<Download size={16} strokeWidth={1.75} />}>
          {t('animals.carnet.export')}
        </Button>
      </div>
    </ConfirmDelete>
  );
}
