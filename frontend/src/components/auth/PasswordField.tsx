'use client';

import { useState, type ReactNode, type Ref } from 'react';
import { useTranslations } from 'next-intl';
import { Field } from '@/components/ui';

export interface PasswordFieldProps {
  id: string;
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  autoComplete: 'current-password' | 'new-password';
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  disabled?: boolean;
  inputRef?: Ref<HTMLInputElement>;
}

/**
 * Champ de mot de passe avec « Afficher ». Remplace le champ de confirmation : on relit ce que l'on a
 * tapé au lieu de le taper deux fois en aveugle.
 */
export function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  hint,
  error,
  required,
  disabled,
  inputRef,
}: PasswordFieldProps) {
  const t = useTranslations('auth');
  const [shown, setShown] = useState(false);
  return (
    <Field label={label} hint={hint} error={error} id={id}>
      {(control) => (
        <div className="relative">
          <input
            {...control}
            ref={inputRef}
            type={shown ? 'text' : 'password'}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            autoComplete={autoComplete}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required={required}
            disabled={disabled}
            className="w-full pr-24"
          />
          <button
            type="button"
            onClick={() => setShown((v) => !v)}
            aria-label={shown ? t('hidePassword') : t('showPassword')}
            aria-controls={id}
            disabled={disabled}
            className="absolute inset-y-0 right-0 inline-flex min-h-11 items-center rounded-control px-3 text-ui font-medium text-ink-2 transition-colors hover:text-ink"
          >
            {shown ? t('hidePasswordShort') : t('showPasswordShort')}
          </button>
        </div>
      )}
    </Field>
  );
}

export default PasswordField;
