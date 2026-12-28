'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { api, type Animal, type IdentificationType } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { localDayKey } from '@/lib/dates';
import { latinName } from '@/lib/today';
import { checkPhotoUrl, compressImageToDataUrl, isImageTooLargeError, isUnsupportedImageError } from '@/lib/image';
import { usePhotoPicker } from '@/components/usePhotoPicker';
import { Button, Field, cx } from '@/components/ui';
import SpeciesPicker, { SPECIES_ERROR_CODES, type PickedSpecies } from '../../_components/SpeciesPicker';
import { FieldRow, FormDialog, SectionError } from './parts';
import { IDENTIFICATION_TYPES, animalEditValues, buildAnimalUpdate, parentCandidates, type AnimalEditValues } from './animalEdit';
import { DATE_ERROR_KEYS, checkDate } from './formValues';

/** Partie du formulaire sur laquelle s'ouvrir, selon le bouton qui l'a demandé. */
export type EditStart = 'essentials' | 'health' | 'family';

/** Familles refusées par l'API : la liste des parents les écarte déjà, sauf données changées entre-temps. */
const LINEAGE_ERROR_CODES: Record<string, string> = {
  PARENT_IS_DESCENDANT: 'animals.family.errors.descendant',
  PARENT_BORN_AFTER_CHILD: 'animals.family.errors.bornAfter',
  LINEAGE_SPECIES_MISMATCH: 'animals.family.errors.otherGroup',
  SAME_ANIMAL_BOTH_PARENTS: 'animals.family.errors.sameAnimal',
  SEX_CONFLICTS_WITH_OFFSPRING: 'animals.family.errors.sexConflict',
};

interface Props {
  animal: Animal;
  /** Nom de l'espèce actuelle, si sa fiche est chargée. */
  species?: { common?: string; latin?: string };
  /** L'animal a-t-il des petits enregistrés ? */
  hasOffspring?: boolean;
  token: string | null;
  start?: EditStart;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

/** Choix exclusif court (sexe, stérilisation) : un seul geste, sans liste déroulante. */
function Segmented<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  options: Array<{ value: T; label: string }>;
  value: string;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="m-0 grid min-w-0 content-start border-0 p-0">
      <legend className="mb-1.5 p-0 text-ui font-medium text-ink">{legend}</legend>
      <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-control border border-line-field p-1">
        {options.map((option) => (
          <label
            key={option.value}
            className={cx(
              'flex min-h-9 cursor-pointer items-center justify-center rounded-[4px] px-2 text-center text-ui font-medium transition-colors pointer-coarse:min-h-11',
              'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-focus',
              value === option.value ? 'bg-accent text-on-accent' : 'text-ink hover:bg-sunken',
            )}
          >
            <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} className="sr-only" />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="m-0 grid min-w-0 gap-4 border-0 border-t border-line p-0 pt-4">
      <legend className="float-left w-full p-0 font-display text-h4 font-semibold text-ink">{title}</legend>
      {children}
    </fieldset>
  );
}

/** Modale « Modifier l'animal » (montée uniquement quand elle est ouverte). */
export default function EditAnimalModal({ animal, species, hasOffspring = false, token, start = 'essentials', onClose, onSaved }: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const [values, setValues] = useState<AnimalEditValues>(() => animalEditValues(animal));
  const [errors, setErrors] = useState<{ name?: string; species?: string; birthDate?: string }>({});
  /** Correction de l'espèce en cours : `picked` reste `null` tant qu'aucune n'est choisie. */
  const [correcting, setCorrecting] = useState(false);
  const [picked, setPicked] = useState<PickedSpecies | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  /** Animaux du compte (parents possibles) ; `null` tant que la liste n'est pas chargée. */
  const [candidates, setCandidates] = useState<Animal[] | null>(null);
  const [parentsFailed, setParentsFailed] = useState(false);
  const [parentsAttempt, setParentsAttempt] = useState(0);
  const [photoBusy, setPhotoBusy] = useState(false);
  const today = localDayKey(new Date());

  const set = (patch: Partial<AnimalEditValues>) => {
    setValues((previous) => ({ ...previous, ...patch }));
    setErrors({});
    setError('');
  };

  // Un parent peut être archivé : sa filiation reste vraie.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api
      .getAllAnimals(token)
      .then((list) => {
        if (cancelled) return;
        setCandidates(list);
        setParentsFailed(false);
      })
      .catch(() => !cancelled && setParentsFailed(true));
    return () => {
      cancelled = true;
    };
  }, [token, parentsAttempt]);

  const nameRef = useRef<HTMLInputElement>(null);
  const speciesRef = useRef<HTMLInputElement>(null);
  const correctRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (correcting) speciesRef.current?.focus();
  }, [correcting]);
  const pickSpecies = (next: PickedSpecies | null) => {
    setPicked(next);
    set({ speciesId: next?.id ?? animal.speciesId });
  };
  const keepSpecies = () => {
    pickSpecies(null);
    setCorrecting(false);
    // Le bouton « Corriger » revient à la place du champ : le focus le suit.
    requestAnimationFrame(() => correctRef.current?.focus());
  };
  const speciesChanged = values.speciesId !== animal.speciesId;
  const allergiesRef = useRef<HTMLTextAreaElement>(null);
  const fatherRef = useRef<HTMLSelectElement>(null);
  const initialFocus = { essentials: nameRef, health: allergiesRef, family: fatherRef }[start];

  const handlePhotoFile = async (file: Blob) => {
    setPhotoBusy(true);
    try {
      set({ photoUrl: await compressImageToDataUrl(file) });
    } catch (err) {
      setError(t(isImageTooLargeError(err) ? 'animals.photoTooLarge' : isUnsupportedImageError(err) ? 'animals.photoUnsupported' : 'animals.photoUpdateError'));
    } finally {
      setPhotoBusy(false);
    }
  };
  // Web : sélecteur de fichier ; app native : appareil photo ou galerie (W6-05).
  const { inputRef: photoInputRef, open: openPhotoPicker, onChange: onPhotoInputChange } = usePhotoPicker({ onFile: handlePhotoFile, onError: setError, target: { kind: 'animal', id: animal.id } });

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!token) return;
    const birth = checkDate(values.birthDate, { past: true, today });
    const found = {
      name: values.name.trim() ? undefined : t('animals.nameRequired'),
      species: correcting && !picked ? t('animals.edit.speciesMissing') : undefined,
      birthDate: birth ? t(DATE_ERROR_KEYS[birth]) : undefined,
    };
    setErrors(found);
    if (found.name || found.species || found.birthDate) return;
    const photoCheck = checkPhotoUrl(values.photoUrl);
    if (photoCheck !== 'ok') {
      setError(t(photoCheck === 'insecure' ? 'animals.photoUrlInsecure' : 'animals.photoUrlInvalid'));
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await api.updateAnimal(animal.id, buildAnimalUpdate(animal, values), token);
    } catch (err) {
      console.error('Error updating animal:', err);
      setError(t(errorKey(err, { codes: { ...SPECIES_ERROR_CODES, ...LINEAGE_ERROR_CODES }, fallback: 'animals.edit.saveError' })));
      return;
    } finally {
      setSubmitting(false);
    }
    onClose();
    await onSaved();
  };

  // Parents possibles : même espèce, puis espèces et races proches, nommées. Le parent actuel reste proposé (même s'il
  // ne correspond plus) pour ne jamais être retiré à l'insu de l'utilisateur.
  const loaded = candidates !== null;
  const parentOptions = (role: 'father' | 'mother') => {
    const parents = parentCandidates(animal, candidates, role, values, picked?.name);
    const related = parents.filter((parent) => parent.relatedSpecies);
    return (
      <>
        <option value="">{t('animals.family.none')}</option>
        {parents
          .filter((parent) => !parent.relatedSpecies)
          .map((parent) => (
            <option key={parent.id} value={parent.id}>
              {parent.name}
            </option>
          ))}
        {related.length > 0 ? (
          <optgroup label={t('animals.family.relatedSpecies')}>
            {related.map(({ id, name, relatedSpecies }) => (
              <option key={id} value={id}>
                {[name, (locale === 'fr' && relatedSpecies?.commonNameFr) || latinName(relatedSpecies)].filter(Boolean).join(' · ')}
              </option>
            ))}
          </optgroup>
        ) : null}
      </>
    );
  };

  return (
    <FormDialog
      open
      title={t('animals.edit.title', { name: animal.name })}
      onClose={onClose}
      onSubmit={handleSave}
      submitting={submitting || photoBusy}
      error={error}
      initialFocusRef={initialFocus}
      ownErrors
    >
      <Field label={t('animals.animalName')} required error={errors.name} id="edit-animal-name">
        <input ref={nameRef} type="text" value={values.name} onChange={(e) => set({ name: e.target.value })} autoComplete="off" maxLength={100} />
      </Field>
      {correcting ? (
        <div className="grid gap-2">
          <SpeciesPicker id="edit-animal-species" label={t('animals.edit.species')} value={picked} onChange={pickSpecies} error={errors.species} inputRef={speciesRef} />
          {speciesChanged ? (
            <p className="m-0 text-ui text-ink-2">
              {t('animals.edit.speciesNote')}
              {animal.fatherId || animal.motherId || hasOffspring ? ` ${t('animals.edit.speciesFamilyNote')}` : ''}
            </p>
          ) : null}
          <Button variant="quiet" size="sm" className="justify-self-start" onClick={keepSpecies}>
            {t('animals.edit.keepSpecies')}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="m-0 min-w-0">
            <span className="block text-ui font-medium text-ink">{t('animals.edit.species')}</span>
            {species?.common || species?.latin ? (
              <span className="text-body text-ink-2">
                {species.common}
                {species.common && species.latin ? ' · ' : null}
                {species.latin ? (
                  <i lang="la" className="latin">
                    {species.latin}
                  </i>
                ) : null}
              </span>
            ) : null}
          </p>
          <Button ref={correctRef} variant="secondary" size="sm" onClick={() => setCorrecting(true)}>
            {t('animals.edit.correctSpecies')}
          </Button>
        </div>
      )}
      <Field label={t('animals.birthDate')} hint={t('animals.birthDateHelp')} error={errors.birthDate} id="edit-animal-birthdate">
        <input type="date" className="font-mono" value={values.birthDate} max={today} onChange={(e) => set({ birthDate: e.target.value })} />
      </Field>
      <Segmented
        legend={t('animals.sex')}
        name="edit-animal-sex"
        value={values.sex}
        onChange={(sex) => set({ sex })}
        options={(['male', 'female', 'unknown'] as const).map((sex) => ({ value: sex, label: t(`animals.${sex}`) }))}
      />
      <Segmented
        legend={t('animals.identity.sterilized')}
        name="edit-animal-sterilized"
        value={values.sterilized}
        onChange={(sterilized) => set({ sterilized })}
        options={[
          { value: 'yes', label: t('animals.identity.yes') },
          { value: 'no', label: t('animals.identity.no') },
          { value: '', label: t('animals.identity.unknown') },
        ]}
      />

      <Group title={t('animals.edit.healthGroup')}>
        <Field label={t('animals.identity.allergies')} hint={t('animals.identity.allergiesHint')} id="edit-animal-allergies">
          <textarea ref={allergiesRef} value={values.allergies} onChange={(e) => set({ allergies: e.target.value })} rows={2} maxLength={500} />
        </Field>
        <Field label={t('animals.identity.distinctiveMarks')} hint={t('animals.identity.distinctiveMarksHint')} id="edit-animal-marks">
          <textarea value={values.distinctiveMarks} onChange={(e) => set({ distinctiveMarks: e.target.value })} rows={2} maxLength={500} />
        </Field>
      </Group>

      <Group title={t('animals.identity.identification')}>
        <FieldRow>
          <Field label={t('animals.identity.type')} id="edit-animal-identification-type">
            <select value={values.identificationType} onChange={(e) => set({ identificationType: e.target.value as IdentificationType })}>
              {IDENTIFICATION_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`animals.identity.types.${type}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('animals.identity.number')} hint={t('animals.identity.numberHint')} id="edit-animal-identification-number">
            <input type="text" className="font-mono" value={values.identificationNumber} onChange={(e) => set({ identificationNumber: e.target.value })} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={64} />
          </Field>
        </FieldRow>
      </Group>

      <Group title={t('animals.profilePhoto')}>
        <div className="flex flex-wrap items-center gap-3">
          {values.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- aperçu local (data URL ou adresse saisie)
            <img src={values.photoUrl} alt="" className="size-16 rounded-control border border-line bg-sunken object-contain" />
          ) : null}
          <input ref={photoInputRef} type="file" accept="image/*" className="hidden" tabIndex={-1} aria-hidden onChange={onPhotoInputChange} />
          <Button variant="secondary" size="sm" onClick={() => void openPhotoPicker()}>
            {t(values.photoUrl ? 'animals.changePhoto' : 'animals.choosePhotoFile')}
          </Button>
          {values.photoUrl ? (
            <Button variant="quiet" size="sm" onClick={() => set({ photoUrl: '' })}>
              {t('animals.photo.remove')}
            </Button>
          ) : null}
        </div>
        <p className="m-0 text-meta text-ink-2">{t('animals.photoSizeHint')}</p>
        <details>
          <summary className="min-h-9 cursor-pointer text-ui font-medium text-accent-text">{t('animals.photo.useAddress')}</summary>
          <Field label={t('animals.profilePhotoUrl')} id="edit-animal-profile-photo" className="mt-3">
            <input
              type="url"
              value={values.photoUrl.startsWith('data:') ? '' : values.photoUrl}
              onChange={(e) => set({ photoUrl: e.target.value })}
              placeholder={t('animals.profilePhotoPlaceholder')}
              maxLength={2048}
            />
          </Field>
        </details>
      </Group>

      {/* Père et mère : animaux du compte. */}
      <Group title={t('animals.family.title')}>
        {parentsFailed ? <SectionError message={t('animals.family.loadFailed')} onRetry={() => setParentsAttempt((n) => n + 1)} /> : null}
        <FieldRow>
          <Field label={t('animals.edit.father')} id="edit-animal-father">
            <select ref={fatherRef} value={values.fatherId} onChange={(e) => set({ fatherId: e.target.value })} disabled={!loaded} aria-busy={!loaded}>
              {parentOptions('father')}
            </select>
          </Field>
          <Field label={t('animals.edit.mother')} id="edit-animal-mother">
            <select value={values.motherId} onChange={(e) => set({ motherId: e.target.value })} disabled={!loaded} aria-busy={!loaded}>
              {parentOptions('mother')}
            </select>
          </Field>
        </FieldRow>
        <Field label={t('animals.edit.group')} id="edit-animal-group">
          <input type="text" value={values.groupName} onChange={(e) => set({ groupName: e.target.value })} placeholder={t('animals.family.groupPlaceholder')} autoComplete="off" maxLength={100} />
        </Field>
      </Group>

      <Group title={t('animals.notes')}>
        <Field label={t('animals.edit.freeNotes')} hint={t('animals.notesHelp')} id="edit-animal-notes">
          <textarea value={values.notes} onChange={(e) => set({ notes: e.target.value })} rows={3} maxLength={2000} />
        </Field>
      </Group>
    </FormDialog>
  );
}
