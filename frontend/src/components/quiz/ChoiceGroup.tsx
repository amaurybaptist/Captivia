'use client';

import { useId } from 'react';
import { cx } from '@/components/ui';

interface ChoiceGroupProps<T extends string | number> {
  legend: string;
  hint?: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}

/** Choix unique affiché en entier : des boutons radio, dessinés comme un sélecteur segmenté. */
export default function ChoiceGroup<T extends string | number>({ legend, hint, value, options, onChange }: ChoiceGroupProps<T>) {
  const name = useId();
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0" aria-describedby={hint ? `${name}-hint` : undefined}>
      <legend className="mb-1.5 p-0 text-ui font-medium text-ink">{legend}</legend>
      <div
        className="flex gap-1 rounded-control border border-line-field bg-surface p-1"
      >
        {options.map((option) => (
          <label
            key={option.value}
            className={cx(
              'flex min-h-11 flex-auto cursor-pointer items-center justify-center rounded-[4px] px-1.5 text-center text-ui font-medium whitespace-nowrap transition-colors',
              'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-focus',
              option.value === value ? 'bg-accent text-on-accent' : 'text-ink hover:bg-sunken',
            )}
          >
            <input type="radio" name={name} className="sr-only" checked={option.value === value} onChange={() => onChange(option.value)} />
            {option.label}
          </label>
        ))}
      </div>
      {hint ? (
        <p id={`${name}-hint`} className="m-0 mt-1.5 text-ui text-ink-2">
          {hint}
        </p>
      ) : null}
    </fieldset>
  );
}
