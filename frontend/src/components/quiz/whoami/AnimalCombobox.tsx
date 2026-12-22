'use client';

import { useId, useState, type KeyboardEvent, type Ref } from 'react';
import { useTranslations } from 'next-intl';
import { cx } from '@/components/ui';
import { suggestNames } from '@/lib/quiz/who-am-i/suggest';
import type { Riddle } from '@/lib/quiz/who-am-i/types';

interface AnimalComboboxProps {
  label: string;
  value: string;
  riddles: readonly Riddle[];
  onChange: (value: string) => void;
  ref?: Ref<HTMLInputElement>;
}

/** Saisie libre avec des noms proposés : flèches, Entrée pour reprendre un nom, Échap pour refermer. */
export default function AnimalCombobox({ label, value, riddles, onChange, ref }: AnimalComboboxProps) {
  const t = useTranslations('whoAmI');
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const names = open ? suggestNames(riddles, value) : [];
  // Le nom déjà écrit en entier n'a plus à être proposé.
  const list = names.length === 1 && names[0] === value ? [] : names;
  const shown = list.length > 0;

  const pick = (name: string) => {
    onChange(name);
    setOpen(false);
    setActive(-1);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((current) => (list.length ? (current < 0 && step < 0 ? list.length - 1 : (current + step + list.length) % list.length) : -1));
    } else if (event.key === 'Enter' && shown && active >= 0) {
      event.preventDefault();
      pick(list[active]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      if (shown) setOpen(false);
      else onChange('');
    }
  };

  return (
    <div className="grid scroll-mt-20 gap-1.5">
      <label htmlFor={id} className="text-ui font-medium text-ink">
        {label}
      </label>
      <input
        ref={ref}
        id={id}
        role="combobox"
        aria-expanded={shown}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={shown && active >= 0 ? `${id}-${active}` : undefined}
        type="text"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="send"
        maxLength={60}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
          setActive(-1);
        }}
        // Au pouce, le champ monte en haut : les noms proposés tiennent au-dessus du clavier.
        onFocus={(event) => {
          if (window.matchMedia?.('(pointer: coarse)').matches) event.currentTarget.parentElement?.scrollIntoView({ block: 'start' });
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      <ul id={`${id}-list`} role="listbox" aria-label={t('suggestions')} hidden={!shown} className="m-0 list-none divide-y divide-line rounded-control border border-line-strong bg-surface p-0">
        {list.map((name, index) => (
          <li
            key={name}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === active}
            // Le champ garde le focus : la liste ne se referme pas avant le choix.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => pick(name)}
            className={cx('flex min-h-11 cursor-pointer items-center px-3 text-body text-ink hover:bg-sunken', index === active && 'bg-accent-soft')}
          >
            {name}
          </li>
        ))}
      </ul>
      <p role="status" className="sr-only">
        {open && value.trim().length >= 2 ? t('suggestionCount', { count: list.length }) : ''}
      </p>
    </div>
  );
}
