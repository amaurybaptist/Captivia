'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Camera, ScanBarcode } from 'lucide-react';
import { Button, Field } from '@/components/ui';
import { barcodeBatch, readVaccineLabel, type LabelReading } from '@/lib/vaccination-visit';

export function VaccineLabel({ barcode, photo, batchNumber, onChange, readText, onBusyChange }: { barcode: string; photo: string; batchNumber: string; onChange: (value: { barcode?: string; labelPhoto?: string; batchNumber?: string }) => void; readText?: (photo: string) => Promise<LabelReading>; onBusyChange?: (busy: boolean) => void }) {
  const t = useTranslations('vaccinationVisit');
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  return <div className="grid gap-3 rounded-control border border-line p-3">
    <div className="flex items-center gap-2 font-semibold"><Camera size={18} aria-hidden="true" />{t('label')}</div>
    <Field label={t('photo')} id={id + '-photo'} hint={t('photoHint')}>
      <input type="file" accept="image/*" capture="environment" disabled={busy} onChange={async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        setBusy(true); onBusyChange?.(true);
        setMessage('');
        try {
          const result = await readVaccineLabel(file);
          let scanned: LabelReading | null = null;
          if (readText) {
            try { scanned = await readText(result.labelPhoto); } catch { /* La saisie manuelle reste disponible. */ }
          }
          const foundBarcode = result.barcode || scanned?.barcode || '';
          const proposed = result.batch || barcodeBatch(foundBarcode) || scanned?.batch || '';
          onChange({
            labelPhoto: result.labelPhoto,
            ...(!barcode && foundBarcode ? { barcode: foundBarcode } : {}),
            ...(!batchNumber && proposed ? { batchNumber: proposed } : {}),
          });
          setMessage(proposed ? t('ocrFound', { batch: proposed }) : foundBarcode ? t('scanFound') : t('scanManual'));
        } catch { setMessage(t('photoError')); }
        finally { setBusy(false); onBusyChange?.(false); }
      }} />
    </Field>
    {photo ? <div className="grid justify-items-start gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element -- image privée locale, sans optimisation distante */}
      <img src={photo} alt={t('label')} className="max-h-40 max-w-full rounded-control border border-line object-contain" />
      <Button variant="quiet" size="sm" type="button" onClick={() => onChange({ labelPhoto: '' })}>{t('removePhoto')}</Button>
    </div> : null}
    <Field label={t('barcode')} id={id + '-code'}>
      <input value={barcode} maxLength={200} onChange={(event) => onChange({ barcode: event.target.value })} />
    </Field>
    <p className="m-0 flex items-center gap-2 text-meta text-ink-2" role="status"><ScanBarcode size={16} aria-hidden="true" />{busy ? t('reading') : message || t('scanHint')}</p>
  </div>;
}
