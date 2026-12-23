'use client';

import { useId, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Badge, Button, Field } from '@/components/ui';
import { cx } from '@/components/ui/cx';
import { clampDimension, dimensionsFor, fitOf } from '@/lib/habitat/studio/sizing';
import { HABITAT_SPECIES, habitatSpeciesName } from '@/lib/habitat/studio/species';
import { DIMENSION_MAX, DIMENSION_MIN, HABITAT_LAYOUTS, type Dimensions, type Fit, type HabitatSpecies } from '@/lib/habitat/studio/types';
import { formatDimensions } from './format';

const TONES: Record<Fit, 'danger' | 'warn' | 'ok' | 'neutral'> = { too_small: 'danger', minimum: 'warn', met: 'ok', comfortable: 'ok', unknown: 'neutral' };

/** Une dimension : curseur natif et saisie exacte, reliés au même libellé. `inline` : tout sur une ligne. */
function Dimension({ side, value, inline = false, onChange }: { side: keyof Dimensions; value: number; inline?: boolean; onChange: (value: number) => void }) {
  const t = useTranslations('habitatStudio');
  const id = useId();
  // Frappe en cours, valable tant que la valeur n'a pas changé ailleurs (curseur, « Taille minimale »).
  const [typed, setTyped] = useState<{ text: string; value: number } | null>(null);
  const draft = typed && typed.value === value ? typed.text : null;
  const max = side === 'width' ? DIMENSION_MAX : 200;
  const progress = ((Math.min(value, max) - DIMENSION_MIN) / (max - DIMENSION_MIN)) * 100;
  return (
    <div className={cx('grid items-center gap-x-3', inline ? 'grid-cols-[auto_minmax(0,1fr)_4.25rem] max-sm:gap-x-2.5' : 'grid-cols-[minmax(0,1fr)_6.75rem]')}>
      <label htmlFor={`${id}-number`} className={cx('text-ui font-medium text-ink', inline && 'w-[var(--dimension-label)]')}>
        {t(`dimensions.${side}`)}
      </label>
      <div className={cx('flex items-center gap-1.5', inline && 'order-last')}>
        <input
          id={`${id}-number`}
          type="number"
          inputMode="numeric"
          min={DIMENSION_MIN}
          max={DIMENSION_MAX}
          value={draft ?? value}
          className="w-full px-2 text-right font-mono"
          onChange={(event) => {
            const next = Number(event.target.value);
            // La cuve suit la frappe dès que le nombre est plausible ; le reste attend la sortie du champ.
            const plausible = Number.isFinite(next) && next >= DIMENSION_MIN && next <= DIMENSION_MAX;
            setTyped({ text: event.target.value, value: plausible ? Math.round(next) : value });
            if (plausible) onChange(Math.round(next));
          }}
          onBlur={() => {
            if (draft !== null && draft.trim() !== '') onChange(clampDimension(Number(draft)));
            setTyped(null);
          }}
        />
        {inline ? null : (
          <span aria-hidden="true" className="text-meta text-ink-2">
            cm
          </span>
        )}
      </div>
      <input
        type="range"
        className={cx('habitat-studio-range', !inline && 'col-span-2')}
        min={DIMENSION_MIN}
        max={max}
        step={1}
        value={Math.min(value, max)}
        aria-label={t(`dimensions.${side}`)}
        aria-valuetext={`${value} cm`}
        style={{ '--slider-progress': `${progress}%` } as React.CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}

const SIDES = ['width', 'depth', 'height'] as const;

/** Les tailles publiées par les sources, en un geste. */
function SizePresets({ species, onDimensions }: { species: HabitatSpecies; onDimensions: (d: Dimensions) => void }) {
  const t = useTranslations('habitatStudio.dimensions');
  const { minimum, recommended } = species;
  if (!minimum && !recommended) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {minimum ? (
        <Button size="sm" variant="secondary" onClick={() => onDimensions(dimensionsFor(minimum))}>
          {t('useMinimum')}
        </Button>
      ) : null}
      {recommended ? (
        <Button size="sm" variant="secondary" onClick={() => onDimensions(dimensionsFor(recommended))}>
          {t('useRecommended')}
        </Button>
      ) : null}
    </div>
  );
}

/** Les trois dimensions et l'avis, attachés sous la scène : sur téléphone, la cuve change sous les yeux. */
export function DimensionsPanel({ id, className, species, dimensions, onDimensions, onClose }: { id: string; className?: string; species: HabitatSpecies; dimensions: Dimensions; onDimensions: (d: Dimensions) => void; onClose: () => void }) {
  const t = useTranslations('habitatStudio');
  const locale = useLocale();
  const fit = fitOf(species, dimensions);
  return (
    <fieldset
      id={id}
      className={cx('habitat-studio-sizes', className)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
    >
      <legend className="sr-only">{t('dimensions.legend')}</legend>
      <p className="m-0 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Badge tone={TONES[fit]} dot>
          {t(`fit.${fit}`)}
        </Badge>
        <span className="font-mono text-meta text-ink-2">{formatDimensions(locale, dimensions)}</span>
      </p>
      {SIDES.map((side) => (
        <Dimension key={side} inline side={side} value={dimensions[side]} onChange={(value) => onDimensions({ ...dimensions, [side]: value })} />
      ))}
      <SizePresets species={species} onDimensions={onDimensions} />
    </fieldset>
  );
}

export interface StudioControlsProps {
  species: HabitatSpecies;
  dimensions: Dimensions;
  /** Animaux de la personne dont l'espèce a une fiche dans l'atelier. */
  animals: { id: string; name: string; speciesId: string }[];
  animalId: string;
  onSpecies: (id: string) => void;
  onAnimal: (id: string) => void;
  onDimensions: (d: Dimensions) => void;
}

export function StudioControls({ species, dimensions, animals, animalId, onSpecies, onAnimal, onDimensions }: StudioControlsProps) {
  const t = useTranslations('habitatStudio');
  const locale = useLocale();
  const fit = fitOf(species, dimensions);
  const collator = new Intl.Collator(locale);
  const minimum = species.minimum ? dimensionsFor(species.minimum) : null;
  const recommended = species.recommended ? dimensionsFor(species.recommended) : null;
  return (
    <div className="grid gap-5">
      {animals.length > 0 ? (
        <Field label={t('animal.label')}>
          <select value={animalId} onChange={(event) => onAnimal(event.target.value)}>
            <option value="">{t('animal.none')}</option>
            {animals.map((animal) => (
              <option key={animal.id} value={animal.id}>
                {animal.name}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <Field label={t('species.label')}>
        <select value={species.id} onChange={(event) => onSpecies(event.target.value)}>
          {HABITAT_LAYOUTS.map((layout) => {
            const options = HABITAT_SPECIES.filter((s) => s.layout === layout).sort((a, b) => collator.compare(habitatSpeciesName(a, locale), habitatSpeciesName(b, locale)));
            return options.length > 0 ? (
              <optgroup key={layout} label={t(`layouts.${layout}`)}>
                {options.map((s) => (
                  <option key={s.id} value={s.id}>
                    {habitatSpeciesName(s, locale)}
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
        </select>
      </Field>
      {/* Petits écrans : ces trois réglages sont dans la scène, sous « Dimensions ». */}
      <fieldset className="m-0 grid gap-4 border-0 p-0 max-lg:hidden">
        <legend className="mb-1 p-0 text-ui font-medium text-ink-2">{t('dimensions.legend')}</legend>
        {SIDES.map((side) => (
          <Dimension key={side} side={side} value={dimensions[side]} onChange={(value) => onDimensions({ ...dimensions, [side]: value })} />
        ))}
      </fieldset>
      <div className="grid gap-3 border-t border-line pt-4">
        <p role="status" className="m-0 grid gap-1.5 text-ui text-ink">
          <span>
            <Badge tone={TONES[fit]} dot>
              {t(`fit.${fit}`)}
            </Badge>
          </span>
          <span className="text-ink-2">
            {fit === 'too_small' && minimum
              ? t('fit.tooSmallDetail', { size: formatDimensions(locale, minimum), count: species.minimum!.forCount })
              : fit === 'minimum' && recommended
                ? t('fit.minimumDetail', { size: formatDimensions(locale, recommended) })
                : fit === 'comfortable'
                  ? t('fit.comfortableDetail')
                  : fit === 'met'
                    ? t('fit.metDetail')
                    : t('fit.unknownDetail')}
          </span>
        </p>
        <SizePresets species={species} onDimensions={onDimensions} />
      </div>
    </div>
  );
}
