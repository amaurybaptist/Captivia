'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui';
import { StatusIcon, useFieldLabel } from '@/components/habitat/readings/shared';
import { READING_FIELDS, type Reading } from '@/lib/habitat/readings/api';
import { assess, formatReading, rangeFor, type HabitatKind, type HabitatProfile } from '@/lib/habitat/readings/metrics';
import { DeleteAction, EditAction, RecordItem, RecordList } from '../_components/parts';

const STEP = 10;

/** Tous les relevés, du plus récent au plus ancien : chacun se corrige ou se supprime. */
export default function ReadingHistory({
  readings,
  kind,
  profile,
  readOnly,
  onEdit,
  onDelete,
}: {
  readings: Reading[];
  kind: HabitatKind;
  profile: HabitatProfile;
  readOnly: boolean;
  onEdit: (reading: Reading) => void;
  onDelete: (reading: Reading) => void;
}) {
  const t = useTranslations('habitatReadings');
  const common = useTranslations('common');
  const locale = useLocale();
  const fieldLabel = useFieldLabel();
  const [visible, setVisible] = useState(STEP);
  const dateFormat = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  return (
    <div className="grid gap-4">
      <RecordList label={t('historyTitle')}>
        {readings.slice(0, visible).map((reading) => {
          const at = new Date(reading.takenAt);
          const date = dateFormat.format(at);
          return (
            <RecordItem
              key={reading.id}
              title={date}
              notes={reading.notes}
              meta={
                <span className="flex flex-wrap gap-x-4 gap-y-1">
                  {READING_FIELDS.map((field) => {
                    const value = reading[field];
                    if (value === null) return null;
                    const status = assess(value, rangeFor(field, kind, profile), at);
                    return (
                      <span key={field} className="inline-flex items-center gap-1">
                        {fieldLabel(field, kind, profile)} <span className="font-mono whitespace-nowrap text-ink">{formatReading(locale, field, value)}</span>
                        {status && status !== 'within' ? (
                          <>
                            <StatusIcon status={status} />
                            <span className="sr-only">{t(`status.${status}`)}</span>
                          </>
                        ) : null}
                      </span>
                    );
                  })}
                </span>
              }
              actions={
                readOnly ? null : (
                  <>
                    <EditAction label={t('editOf', { date })} onClick={() => onEdit(reading)} />
                    <DeleteAction label={t('deleteOf', { date })} onClick={() => onDelete(reading)} />
                  </>
                )
              }
            />
          );
        })}
      </RecordList>
      {readings.length > visible ? (
        <Button variant="secondary" className="justify-self-start" onClick={() => setVisible((n) => n + STEP * 2)}>
          {common('loadMore')}
        </Button>
      ) : null}
    </div>
  );
}
