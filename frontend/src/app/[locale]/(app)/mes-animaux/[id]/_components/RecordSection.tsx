'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';
import { Button, Card } from '@/components/ui';
import { LockedNote, RecordList, SectionError, SectionLoading } from './parts';
import type { Records } from './useRecords';

/** Entrées montrées d'emblée, puis par pas : la fiche se parcourt, l'historique se déplie. */
const FIRST_SHOWN = 5;
const STEP = 20;

interface RecordSectionProps<T extends { id: string }> {
  id: string;
  title: string;
  records: Records<T>;
  /** Entrées dans l'ordre d'affichage. */
  sorted: T[];
  renderItem: (item: T) => ReactNode;
  addLabel: string;
  onAdd: () => void;
  /** Une phrase : à quoi sert la rubrique, tant qu'elle est vide. */
  emptyText: string;
  /** Message d'une rubrique réservée à l'abonnement. */
  lockedText?: string;
  /** Carnet archivé : lecture seule, et rien à montrer d'une rubrique vide. */
  readOnly?: boolean;
  /**
   * Abonnement terminé : ce qui a été écrit reste lisible et supprimable, l'ajout est fermé. La
   * phrase le dit au-dessus de la liste ; vide, la rubrique n'est plus que son message `lockedText`.
   */
  frozenText?: string;
  /** Au-dessus de la liste (courbe de poids). */
  lead?: ReactNode;
}

/**
 * Rubrique du carnet : titre et nombre d'entrées, bouton d'ajout, liste repliée. Vide, elle tient
 * en une phrase. En échec, elle le dit et se recharge seule, sans effacer ce qui était lu.
 */
export default function RecordSection<T extends { id: string }>({
  id,
  title,
  records,
  sorted,
  renderItem,
  addLabel,
  onAdd,
  emptyText,
  lockedText,
  readOnly = false,
  frozenText,
  lead,
}: RecordSectionProps<T>) {
  const t = useTranslations();
  const [shown, setShown] = useState(FIRST_SHOWN);
  const { status, reload } = records;
  const failed = status === 'error' || status === 'missing';
  const total = sorted.length;
  const remaining = total - shown;
  const editable = !readOnly && !frozenText && status !== 'locked';
  const locked = status === 'locked' || (!!frozenText && total === 0);

  // Une rubrique fermée et vide se tait sur un carnet archivé, même avant la réponse de l'API.
  if (readOnly && total === 0 && (status === 'ready' || frozenText)) return null;

  return (
    <Card
      as="section"
      id={id}
      titleId={`${id}-title`}
      title={
        <>
          {title}
          {total > 0 ? (
            <span className="ml-2 font-mono text-meta font-normal text-ink-2">
              <span aria-hidden="true">{total}</span>
              <span className="sr-only">{t('animals.sheet.entries', { count: total })}</span>
            </span>
          ) : null}
        </>
      }
      actions={
        editable && status !== 'loading' && !(failed && total === 0) ? (
          <Button variant="quiet" size="sm" onClick={onAdd} iconStart={<Plus size={16} strokeWidth={1.75} />}>
            {/* Téléphone : un mot, sur la ligne du titre ; le nom lu reste complet. */}
            <span className="max-sm:sr-only">{addLabel}</span>
            <span className="sm:hidden" aria-hidden="true">
              {t('common.add')}
            </span>
          </Button>
        ) : undefined
      }
      className="scroll-mt-20"
    >
      {locked && lockedText ? (
        <LockedNote message={lockedText} />
      ) : status === 'loading' ? (
        <SectionLoading />
      ) : (
        <div className="grid gap-5">
          {failed || status === 'locked' ? (
            <SectionError message={t(total > 0 ? 'animals.sectionErrors.refreshFailed' : 'animals.sectionErrors.loadFailed')} onRetry={reload} />
          ) : null}
          {total === 0 ? (
            failed || status === 'locked' ? null : <p className="m-0 text-ui text-ink-2">{emptyText}</p>
          ) : (
            <>
              {frozenText && !readOnly ? <LockedNote message={frozenText} /> : null}
              {lead}
              <RecordList label={title}>{sorted.slice(0, shown).map(renderItem)}</RecordList>
              {remaining > 0 ? (
                <Button variant="secondary" size="sm" className="justify-self-start" onClick={() => setShown((n) => n + STEP)}>
                  {t('animals.sheet.showMore', { count: Math.min(remaining, STEP), remaining })}
                </Button>
              ) : total > FIRST_SHOWN ? (
                <Button variant="quiet" size="sm" className="justify-self-start" onClick={() => setShown(FIRST_SHOWN)}>
                  {t('animals.sheet.showLess')}
                </Button>
              ) : null}
            </>
          )}
        </div>
      )}
    </Card>
  );
}
