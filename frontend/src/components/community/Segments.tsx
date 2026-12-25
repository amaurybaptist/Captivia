'use client';

import type { ReactNode } from 'react';
import { cx } from '@/components/ui';

/** Choix exclusif et court (deux à quatre valeurs), même dessin partout dans la communauté. */
export default function Segments<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: readonly { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cx('inline-flex w-fit max-w-full rounded-control border border-line-field bg-surface p-0.5', className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cx(
            'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-[4px] px-3 text-ui font-medium transition-colors pointer-coarse:min-h-11',
            value === option.value ? 'bg-accent text-on-accent' : 'text-ink-2 hover:bg-sunken hover:text-ink',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
