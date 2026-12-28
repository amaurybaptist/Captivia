'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { FileUp } from 'lucide-react';
import { api, ApiError, type SpeciesRoutineTemplate } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { localDayKey } from '@/lib/dates';
import { ANIMAL_LIMIT_CODE } from '@/lib/guest';
import { compressImageToDataUrl, isImageTooLargeError, isUnsupportedImageError } from '@/lib/image';
import { Button, Field, Steps, cx } from '@/components/ui';
import { AddAnimalLockedSlot } from '@/components/guest/AddAnimalLockedSlot';
import { LegalReminder } from '@/components/species/LegalReminder';
import { usePhotoPicker } from '@/components/usePhotoPicker';
import FirstCareStep from './FirstCareStep';
import ImportCarnet from './ImportCarnet';
import SpeciesPicker, { SPECIES_ERROR_CODES, type PickedSpecies } from './SpeciesPicker';

export interface AddAnimalFlowProps {
  token: string;
  /** Invité : le message de limite explique le compte, sinon l'abonnement. */
  isGuest: boolean;
  /** Espèce déjà choisie (bouton « Ajouter à mes animaux » d'une fiche espèce) : on passe à l'étape 2. */
  preselected?: { id: number; name: string; label?: string } | null;
  /** Animal créé (la liste peut se recharger) ; `name` sert au message de confirmation. */
  onCreated: (name: string) => void;
  /** Routines ajoutées (nombre) : message de confirmation. */
  onRoutinesAdded?: (count: number) => void;
  /** Parcours terminé ou abandonné. */
  onClose: () => void;
  /** Envoi en cours : la modale parente bloque sa fermeture. */
  onBusyChange?: (busy: boolean) => void;
  /** Niveau des titres d'étape (2 en page, 3 dans une modale déjà titrée). */
  headingLevel?: 2 | 3;
  /** Bouton « Annuler » à la première étape (modale) ; absent dans le parcours d'accueil. */
  cancellable?: boolean;
  className?: string;
}


/**
 * Ajout d'un animal en trois étapes (DESIGN.md § 5.11, `Steps`) : l'espèce, puis le nom et la
 * naissance, puis le premier soin (routines recommandées pour l'espèce, à cocher). Utilisé en
 * modale (« Ajouter un animal ») et en page, pour le premier animal d'un nouvel utilisateur.
 * Appels API inchangés : recherche d'espèce, création, modèles de routines, création de routines.
 */
export default function AddAnimalFlow({
  token,
  isGuest,
  preselected,
  onCreated,
  onRoutinesAdded,
  onClose,
  onBusyChange,
  headingLevel = 3,
  cancellable = true,
  className,
}: AddAnimalFlowProps) {
  const t = useTranslations();
  const locale = useLocale();
  const uid = useId();
  const [step, setStep] = useState(preselected ? 1 : 0);
  /** Reprise d'un carnet exporté, à la place des trois étapes. */
  const [importing, setImporting] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  // Étape 1 : espèce
  const [species, setSpecies] = useState<PickedSpecies | null>(preselected ?? null);

  // Étape 2 : identité
  const [name, setName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [sex, setSex] = useState('');
  const [notes, setNotes] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const photoPick = useRef(0);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; birthDate?: string }>({});
  const nameRef = useRef<HTMLInputElement>(null);
  const birthDateRef = useRef<HTMLInputElement>(null);
  const [limitReached, setLimitReached] = useState(false);

  // Étape 3 : premier soin (routines recommandées de l'espèce, module D)
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [templates, setTemplates] = useState<SpeciesRoutineTemplate[]>([]);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    onBusyChange?.(submitting || adding);
  }, [submitting, adding, onBusyChange]);

  // Changement d'étape : le focus va au titre de l'étape (lecteurs d'écran, clavier).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (!importing) headingRef.current?.focus();
  }, [step, importing]);

  const handlePhotoFile = async (file: Blob) => {
    // Deux photos choisies coup sur coup : la dernière choisie l'emporte, pas la dernière prête.
    const pick = ++photoPick.current;
    setPhotoBusy(true);
    try {
      const url = await compressImageToDataUrl(file);
      if (pick !== photoPick.current) return;
      setPhotoUrl(url);
      setFormError('');
    } catch (err) {
      if (pick !== photoPick.current) return;
      setFormError(isImageTooLargeError(err)
          ? t('animals.photoTooLarge')
          : isUnsupportedImageError(err)
            ? t('animals.photoUnsupported')
            : t('animals.photoUpdateError'));
    } finally {
      if (pick === photoPick.current) setPhotoBusy(false);
    }
  };
  // Web : sélecteur de fichier ; app native : appareil photo ou galerie (W6-05).
  const { inputRef: photoInputRef, open: openPhotoPicker, onChange: onPhotoInputChange } = usePhotoPicker({ onFile: handlePhotoFile, onError: setFormError, target: { kind: 'new-animal' } });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    // Photo encore en préparation : enregistrer maintenant la perdrait.
    if (photoBusy || submitting) return;
    // Une date à moitié saisie arrive vide : seul le champ sait qu'elle est incomplète.
    const birthDateError = birthDateRef.current?.validity?.badInput
      ? t('animals.forms.dateInvalid')
      : birthDate > localDayKey(new Date())
        ? t('animals.forms.dateFuture')
        : undefined;
    const found = { name: name.trim() ? undefined : t('animals.nameRequired'), birthDate: birthDateError };
    setFieldErrors(found);
    if (found.name || found.birthDate) {
      (found.name ? nameRef : birthDateRef).current?.focus();
      return;
    }
    if (!species) {
      setFormError(t('animals.speciesRequired'));
      setStep(0);
      return;
    }
    setSubmitting(true);
    setFormError('');
    try {
      const created = await api.createAnimal(
        {
          name: name.trim(),
          speciesId: species.id,
          birthDate: birthDate || undefined,
          sex: sex || undefined,
          notes: notes || undefined,
          photos: photoUrl ? [photoUrl] : [],
        },
        token,
      );
      onCreated(name.trim());
      // Module D : proposer les routines par défaut de l'espèce.
      const id = (created as { id?: string })?.id;
      if (id) {
        try {
          const list = await api.getRoutineTemplates(id, token, locale);
          setCreatedId(id);
          setTemplates(list);
          setStep(2);
          return;
        } catch (err) {
          // Soins conseillés indisponibles : l'animal est créé, le parcours s'arrête là.
          console.error('Error fetching routine templates:', err);
        }
      }
      onClose();
    } catch (error) {
      // Limite d'animaux (invité / compte gratuit) : explication, jamais de déconnexion.
      if (error instanceof ApiError && error.code === ANIMAL_LIMIT_CODE) {
        setLimitReached(true);
        return;
      }
      // Session perdue : lib/api a déjà tenté le refresh et émis `auth:logout` si elle est
      // révoquée (la page redirige alors). Jamais de logout() ici.
      if (error instanceof ApiError && error.status === 401) return;
      console.error('Error creating animal:', error);
      setFormError(
        t(
          errorKey(error, {
            codes: SPECIES_ERROR_CODES,
            fallback: 'animals.errorAdding',
          }),
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const stepLabels = [t('onboarding.stepSpecies'), t('onboarding.stepIdentity'), t('onboarding.stepCare')];
  const Heading = `h${headingLevel}` as const;

  if (importing) {
    return (
      <div className={className}>
        <ImportCarnet
          token={token}
          isGuest={isGuest}
          headingRef={headingRef}
          headingLevel={headingLevel}
          onImported={(imported) => {
            onCreated(imported);
            onClose();
          }}
          onBack={() => setImporting(false)}
          onBusyChange={setAdding}
        />
      </div>
    );
  }

  return (
    <div className={cx('grid gap-5', className)}>
      <Steps
        steps={stepLabels}
        current={step}
        aria-label={t('onboarding.stepsLabel')}
        progressLabel={t('onboarding.progress', { current: step + 1, total: stepLabels.length })}
      />

      {step === 0 ? (
        <div className="grid gap-4">
          <div className="grid gap-1">
            <Heading ref={headingRef} tabIndex={-1} className="m-0 font-display text-h4 font-semibold text-ink outline-none">
              {t('onboarding.speciesTitle')}
            </Heading>
            <p className="m-0 text-ui text-ink-2">{t('onboarding.speciesText')}</p>
          </div>
          <SpeciesPicker id="animal-species" label={t('animals.species')} value={species} onChange={setSpecies} />
          {formError ? (
            <p role="alert" className="m-0 text-ui font-medium text-danger">
              {formError}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => { setFormError(''); setStep(1); }} disabled={!species}>
              {t('common.next')}
            </Button>
            {cancellable ? (
              <Button variant="secondary" onClick={onClose}>
                {t('common.cancel')}
              </Button>
            ) : null}
          </div>
          <div className="border-t border-line pt-3">
            <Button variant="quiet" size="sm" onClick={() => setImporting(true)} iconStart={<FileUp size={16} strokeWidth={1.75} />}>
              {t('animals.import.link')}
            </Button>
          </div>
        </div>
      ) : null}

      {step === 1 ? (
        <form onSubmit={handleCreate} className="grid gap-4" noValidate>
          <div className="grid gap-1">
            <Heading ref={headingRef} tabIndex={-1} className="m-0 font-display text-h4 font-semibold text-ink outline-none">
              {t('onboarding.identityTitle')}
            </Heading>
            <p className="m-0 text-ui text-ink-2">
              {t('onboarding.identityText')}{' '}
              {species?.label && species.label !== species.name ? <span className="text-ink">{species.label} · </span> : null}
              <i lang="la" className="latin text-ink">{species?.name}</i>
            </p>
            {/* Venu d'une fiche espèce : l'étape du choix, qui porte ce rappel, n'a pas été vue. */}
            {preselected && species?.id === preselected.id ? <LegalReminder speciesId={species.id} /> : null}
          </div>
          <Field label={t('animals.animalName')} required error={fieldErrors.name} id="animal-name">
            <input ref={nameRef} type="text" value={name} onChange={(e) => { setName(e.target.value); setFieldErrors((found) => ({ ...found, name: undefined })); }} placeholder={t('animals.namePlaceholder')} autoComplete="off" maxLength={100} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('animals.birthDate')} hint={t('animals.birthDateHelp')} error={fieldErrors.birthDate} id="animal-birthdate">
              <input ref={birthDateRef} type="date" value={birthDate} max={localDayKey(new Date())} onChange={(e) => { setBirthDate(e.target.value); setFieldErrors((found) => ({ ...found, birthDate: undefined })); }} className="font-mono" />
            </Field>
            <fieldset className="m-0 grid min-w-0 content-start gap-1.5 border-0 p-0">
              <legend className="mb-1.5 p-0 text-ui font-medium text-ink">{t('animals.sex')}</legend>
              <div className="grid grid-cols-3 gap-1 rounded-control border border-line-field p-1">
                {['male', 'female', 'unknown'].map((value) => (
                  <label
                    key={value}
                    className={cx(
                      'flex min-h-9 cursor-pointer items-center justify-center rounded-[4px] px-2 text-ui font-medium transition-colors pointer-coarse:min-h-11',
                      'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-focus',
                      sex === value ? 'bg-accent text-on-accent' : 'text-ink hover:bg-sunken',
                    )}
                  >
                    <input type="radio" name={`${uid}-sex`} value={value} checked={sex === value} onChange={(e) => setSex(e.target.value)} className="sr-only" />
                    {t(`animals.${value}`)}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
          <div className="grid gap-1.5">
            <span className="text-ui font-medium text-ink">{t('animals.profilePhoto')}</span>
            <div className="flex flex-wrap items-center gap-3">
              {photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- aperçu local (data URL)
                <img src={photoUrl} alt="" className="size-14 rounded-control border border-line bg-sunken object-contain" />
              ) : null}
              <input ref={photoInputRef} type="file" accept="image/*" className="hidden" tabIndex={-1} aria-hidden onChange={onPhotoInputChange} />
              <Button variant="secondary" size="sm" onClick={() => void openPhotoPicker()}>
                {t('animals.choosePhotoFile')}
              </Button>
            </div>
            <p className="m-0 text-meta text-ink-2">{t('animals.photoSizeHint')}</p>
          </div>
          <Field label={t('animals.notes')} id="animal-notes">
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('animals.notesPlaceholder')} rows={3} maxLength={2000} />
          </Field>
          {formError ? (
            <p role="alert" className="m-0 text-ui font-medium text-danger">
              {formError}
            </p>
          ) : null}
          {limitReached ? <AddAnimalLockedSlot isGuest={isGuest} /> : null}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" loading={submitting || photoBusy} disabled={limitReached}>
              {t('common.save')}
            </Button>
            <Button variant="secondary" onClick={() => setStep(0)} disabled={submitting}>
              {t('common.previous')}
            </Button>
          </div>
        </form>
      ) : null}

      {step === 2 && createdId ? (
        <FirstCareStep
          animalId={createdId}
          name={name}
          token={token}
          templates={templates}
          headingRef={headingRef}
          headingLevel={headingLevel}
          onAdded={onRoutinesAdded}
          onClose={onClose}
          onBusyChange={setAdding}
        />
      ) : null}
    </div>
  );
}
