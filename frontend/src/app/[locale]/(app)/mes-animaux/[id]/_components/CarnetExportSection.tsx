'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Download, FileText } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { api, type Animal } from '@/lib/api';
import { localDayKey } from '@/lib/dates';
import { animalCarnetPath } from '@/lib/platform';
import { Button, Card, buttonClasses } from '@/components/ui';
import type { Notify } from './useRecordForm';

interface Props {
  animal: Animal;
  token: string | null;
  notify: Notify;
}

/** Télécharge toutes les données du carnet (JSON). */
export async function downloadCarnetData(animal: Animal, token: string): Promise<void> {
  const url = await api.exportCarnet(animal.id, token);
  const link = document.createElement('a');
  link.href = url;
  link.download = `carnet-${animal.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${localDayKey(new Date())}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Le carnet à emporter : la page à imprimer d'abord, le fichier de données ensuite. */
export default function CarnetExportSection({ animal, token, notify }: Props) {
  const t = useTranslations();
  const [exporting, setExporting] = useState(false);

  const handleExport = async () => {
    if (!token) return;
    setExporting(true);
    try {
      await downloadCarnetData(animal, token);
      notify(t('animals.carnet.exportSuccess'), 'success');
    } catch (err) {
      console.error('Error exporting carnet:', err);
      notify(t('animals.carnet.exportError'), 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Card as="section" id="carnet" title={t('animals.sheet.carnetTitle')} titleId="carnet-title" className="scroll-mt-20">
      <p className="m-0 mb-4 text-ui text-ink-2">{t('animals.sheet.carnetText')}</p>
      <div className="grid justify-items-start gap-2">
        <Link href={animalCarnetPath(animal.id)} className={buttonClasses({ variant: 'secondary' })}>
          <FileText size={18} strokeWidth={1.75} aria-hidden="true" />
          {t('animals.sheet.openCarnet')}
        </Link>
        <Button variant="quiet" size="sm" onClick={() => void handleExport()} loading={exporting} iconStart={<Download size={16} strokeWidth={1.75} />}>
          {t('animals.carnet.export')}
        </Button>
      </div>
    </Card>
  );
}
