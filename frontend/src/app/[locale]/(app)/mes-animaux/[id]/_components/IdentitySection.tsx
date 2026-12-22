'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Pencil } from 'lucide-react';
import type { Animal } from '@/lib/api';
import { Button, Card } from '@/components/ui';
import { Mono } from './parts';
import { useFormatters } from './useFormatters';

/**
 * Identité : ce qu'un vétérinaire ou un refuge demande en premier. Seules les lignes renseignées
 * s'affichent ; les allergies sont déjà en tête de fiche.
 */
export default function IdentitySection({ animal, onEdit }: { animal: Animal; onEdit: () => void }) {
  const t = useTranslations();
  const { formatDate } = useFormatters();
  const known = animal.sex === 'male' || animal.sex === 'female';
  const rows: Array<[string, ReactNode]> = [
    ...(animal.birthDate ? [[t('animals.birthDate'), <Mono key="birth">{formatDate(animal.birthDate)}</Mono>] as [string, ReactNode]] : []),
    ...(known ? [[t('animals.sex'), t(`animals.${animal.sex}`)] as [string, ReactNode]] : []),
    ...(animal.sterilized == null ? [] : [[t('animals.identity.sterilized'), t(animal.sterilized ? 'animals.identity.yes' : 'animals.identity.no')] as [string, ReactNode]]),
    ...(animal.identificationNumber
      ? [[t(`animals.identity.types.${animal.identificationType ?? 'other'}`), <Mono key="number">{animal.identificationNumber}</Mono>] as [string, ReactNode]]
      : []),
    ...(animal.distinctiveMarks ? [[t('animals.identity.distinctiveMarks'), animal.distinctiveMarks] as [string, ReactNode]] : []),
    ...(animal.notes ? [[t('animals.notes'), animal.notes] as [string, ReactNode]] : []),
  ];
  const complete = known && animal.sterilized != null && !!animal.identificationNumber && !!animal.birthDate;

  return (
    <Card
      as="section"
      id="identite"
      title={t('animals.identity.title')}
      titleId="identite-title"
      className="scroll-mt-20"
      actions={
        <Button variant="quiet" size="sm" onClick={onEdit} iconStart={<Pencil size={16} strokeWidth={1.75} />}>
          {t(complete || animal.archivedAt ? 'common.edit' : 'animals.identity.complete')}
        </Button>
      }
    >
      {rows.length > 0 ? (
        <dl className="m-0 grid gap-3">
          {rows.map(([label, value]) => (
            <div key={label} className="grid gap-0.5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
              <dt className="text-ui text-ink-2">{label}</dt>
              <dd className="m-0 text-body break-words whitespace-pre-line text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="m-0 text-ui text-ink-2">{t(animal.archivedAt ? 'carnetPrint.notSpecified' : 'animals.identity.empty')}</p>
      )}
    </Card>
  );
}
