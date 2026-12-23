'use client';

import { useEffect, useRef, useState, type ChangeEvent, type RefObject } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { FileUp } from 'lucide-react';
import { api, ApiError, type CarnetImportPreview, type CarnetImportSection } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { CarnetFileError, readCarnetFile, type CarnetFile } from '@/lib/carnet-import';
import { ANIMAL_LIMIT_CODE } from '@/lib/guest';
import { commonName, latinName, type SpeciesSheet } from '@/lib/today';
import { AddAnimalLockedSlot } from '@/components/guest/AddAnimalLockedSlot';
import { Alert, Button } from '@/components/ui';
import { SPECIES_ERROR_CODES } from './SpeciesPicker';

/** Rubriques du fichier, dans l'ordre de la fiche, avec leur libellé compté. */
const SECTIONS: [CarnetImportSection, string][] = [
  ['routines', 'remove.counts.routines'],
  ['medications', 'remove.counts.medications'],
  ['vaccinations', 'remove.counts.vaccinations'],
  ['measurements', 'remove.counts.measurements'],
  ['vetAppointments', 'remove.counts.appointments'],
  ['healthRecords', 'remove.counts.healthRecords'],
  ['breedingRecords', 'remove.counts.breeding'],
  ['environmentReadings', 'import.counts.readings'],
  ['actionLogs', 'import.counts.actions'],
];

const ERROR_CODES: Record<string, string> = {
  ...SPECIES_ERROR_CODES,
  CARNET_IMPORT_FORMAT: 'animals.import.errors.format',
  CARNET_IMPORT_VERSION: 'animals.import.errors.version',
  CARNET_IMPORT_TOO_LARGE: 'animals.import.errors.tooLarge',
  BODY_TOO_DEEP: 'animals.import.errors.format',
};

/**
 * Reprendre un carnet exporté par Captivia (animal adopté, carnet supprimé par erreur) : le fichier,
 * puis ce qu'il contient, puis l'ajout. Rien n'est créé avant la confirmation.
 */
export default function ImportCarnet({
  token,
  isGuest,
  headingRef,
  headingLevel,
  onImported,
  onBack,
  onBusyChange,
}: {
  token: string;
  isGuest: boolean;
  headingRef: RefObject<HTMLHeadingElement | null>;
  headingLevel: 2 | 3;
  onImported: (name: string) => void;
  onBack: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const t = useTranslations('animals');
  const tRoot = useTranslations();
  const locale = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const foundRef = useRef<HTMLHeadingElement>(null);
  const [file, setFile] = useState<CarnetFile | null>(null);
  const [found, setFound] = useState<CarnetImportPreview | null>(null);
  const [species, setSpecies] = useState<SpeciesSheet | null>(null);
  const [busy, setBusy] = useState<'reading' | 'adding' | null>(null);
  const [error, setError] = useState('');
  const [limitReached, setLimitReached] = useState(false);

  useEffect(() => {
    onBusyChange(busy === 'adding');
  }, [busy, onBusyChange]);

  useEffect(() => {
    headingRef.current?.focus();
  }, [headingRef]);

  // Le contenu du fichier s'affiche : le focus va à son titre.
  useEffect(() => {
    if (found) foundRef.current?.focus();
  }, [found]);

  const fail = (err: unknown) => {
    if (err instanceof ApiError && err.status === 401) return;
    if (err instanceof ApiError && err.code === ANIMAL_LIMIT_CODE) {
      setLimitReached(true);
      return;
    }
    if (err instanceof CarnetFileError) {
      setError(t(`import.errors.${err.reason}`));
      return;
    }
    console.error('Error importing carnet:', err);
    setError(
      tRoot(errorKey(err, { codes: ERROR_CODES, statuses: { 413: 'animals.import.errors.tooLarge' }, fallback: 'animals.import.errors.failed' })),
    );
  };

  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    // Même fichier choisi deux fois de suite : le navigateur doit le signaler à nouveau.
    event.target.value = '';
    if (!chosen) return;
    setBusy('reading');
    setError('');
    setFound(null);
    setSpecies(null);
    setLimitReached(false);
    try {
      const carnet = await readCarnetFile(chosen);
      const preview = await api.previewCarnetImport(carnet.carnet, token);
      setFile(carnet);
      setFound(preview);
      // Nom de l'espèce : un confort, l'aperçu s'en passe.
      api
        .getSpecies(String(preview.animal.speciesId), locale)
        .then((sheet) => setSpecies(sheet as SpeciesSheet))
        .catch(() => undefined);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  };

  const add = async () => {
    if (!file || !found) return;
    setBusy('adding');
    setError('');
    try {
      await api.importCarnet(file.carnet, token);
      onImported(found.animal.name);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  };

  const Heading = `h${headingLevel}` as const;
  const Sub = `h${headingLevel + 1}` as 'h3' | 'h4';
  const kept = found ? SECTIONS.filter(([key]) => found.sections[key].kept > 0) : [];
  const skipped = found ? SECTIONS.reduce((sum, [key]) => sum + found.sections[key].skipped, 0) : 0;
  const speciesLabel = species ? (commonName(species, locale) ?? latinName(species)) : null;

  return (
    <div className="grid gap-4">
      <div className="grid gap-1">
        <Heading ref={headingRef} tabIndex={-1} className="m-0 font-display text-h4 font-semibold text-ink outline-none">
          {t('import.title')}
        </Heading>
        <p className="m-0 max-w-prose text-ui text-ink-2">{t('import.text')}</p>
      </div>

      <input ref={inputRef} type="file" accept=".json,application/json" className="hidden" tabIndex={-1} aria-hidden data-testid="carnet-file" onChange={(event) => void pick(event)} />
      <div>
        <Button
          variant={found ? 'quiet' : 'primary'}
          size={found ? 'sm' : undefined}
          onClick={() => inputRef.current?.click()}
          loading={busy === 'reading'}
          disabled={busy === 'adding'}
          iconStart={<FileUp size={18} strokeWidth={1.75} />}
        >
          {t(found ? 'import.chooseOther' : 'import.choose')}
        </Button>
      </div>

      {found ? (
        <section aria-labelledby="import-found" className="grid gap-3 border-t border-line pt-4">
          <div className="grid gap-0.5">
            <Sub id="import-found" ref={foundRef} tabIndex={-1} className="m-0 font-display text-h4 font-semibold text-ink outline-none">
              {found.animal.name}
            </Sub>
            {speciesLabel ? <p className="m-0 text-ui text-ink-2">{speciesLabel}</p> : null}
          </div>
          {kept.length > 0 ? (
            <ul className="m-0 grid gap-1 pl-5 text-ui text-ink">
              {kept.map(([key, label]) => (
                <li key={key}>{t(label, { count: found.sections[key].kept })}</li>
              ))}
            </ul>
          ) : (
            <p className="m-0 text-ui text-ink-2">{t('import.empty')}</p>
          )}
          {skipped > 0 ? <Alert severity="warning" title={t('import.skipped', { count: skipped })} /> : null}
          {file?.photoLeftOut ? <p className="m-0 text-ui text-ink-2">{t('import.noPhoto')}</p> : null}
          <p className="m-0 max-w-prose text-ui text-ink-2">{t('import.before')}</p>
        </section>
      ) : null}

      {error ? (
        <p role="alert" className="m-0 text-ui font-medium text-danger">
          {error}
        </p>
      ) : null}
      {limitReached ? <AddAnimalLockedSlot isGuest={isGuest} /> : null}
      <div className="flex flex-wrap gap-3">
        {found ? (
          <Button onClick={() => void add()} loading={busy === 'adding'} disabled={busy === 'reading' || limitReached}>
            {t('import.confirm', { name: found.animal.name })}
          </Button>
        ) : null}
        <Button variant="secondary" onClick={onBack} disabled={busy === 'adding'}>
          {tRoot('common.previous')}
        </Button>
      </div>
    </div>
  );
}
