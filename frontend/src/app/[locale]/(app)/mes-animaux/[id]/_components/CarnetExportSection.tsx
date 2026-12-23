'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Download, FileText } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { api, type Animal } from '@/lib/api';
import { localDayKey } from '@/lib/dates';
import { carnetFileName } from '@/lib/carnet-share';
import { animalCarnetPath } from '@/lib/platform';
import { saveOrShareFile, type SaveOutcome } from '@/lib/save-file';
import { Button, Card, buttonClasses } from '@/components/ui';
import type { Notify } from './useRecordForm';

interface Props {
  animal: Animal;
  token: string | null;
  notify: Notify;
}

/** Toutes les données du carnet (JSON) : téléchargées sur le site, partagées dans l'app. */
export async function downloadCarnetData(animal: Animal, token: string): Promise<SaveOutcome> {
  const blob = await api.exportCarnet(animal.id, token);
  return saveOrShareFile(blob, carnetFileName(animal.name, localDayKey(new Date()), 'json'));
}

/** Le carnet à emporter : la page à imprimer d'abord, le fichier de données ensuite. */
export default function CarnetExportSection({ animal, token, notify }: Props) {
  const t = useTranslations();
  const [exporting, setExporting] = useState(false);

  const handleExport = async () => {
    if (!token) return;
    setExporting(true);
    try {
      const result = await downloadCarnetData(animal, token);
      if (result !== 'cancelled') notify(t(result === 'shared' ? 'files.ready' : 'animals.carnet.exportSuccess'), 'success');
    } catch (err) {
      console.error('Error exporting carnet:', err);
      notify(t('animals.carnet.exportError'), 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Card as="section" id="carnet" title={t('animals.sheet.carnetTitle')} titleId="carnet-title" className="scroll-mt-20">
      {animal.archivedAt ? null : <p className="m-0 mb-4 text-ui text-ink-2">{t('animals.sheet.carnetText')}</p>}
      <div className="grid justify-items-start gap-2">
        <Link href={animalCarnetPath(animal.id)} className={buttonClasses({ variant: 'secondary' })}>
          <FileText size={18} strokeWidth={1.75} aria-hidden="true" />
          {t('animals.sheet.openCarnet')}
        </Link>
        <Button variant="quiet" size="sm" onClick={() => void handleExport()} loading={exporting} iconStart={<Download size={16} strokeWidth={1.75} />}>
          {t('animals.carnet.export')}
        </Button>
        <p className="m-0 max-w-prose text-meta text-ink-2">{t('animals.carnet.handover', { add: t('animals.addAnimal') })}</p>
      </div>
    </Card>
  );
}
