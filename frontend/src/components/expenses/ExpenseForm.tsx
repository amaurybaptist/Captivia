'use client';

import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Trash2 } from 'lucide-react';
import { Button, Field, cx } from '@/components/ui';
import { CURRENCY_CODES, CURRENCY_DECIMALS, MAX_AMOUNT, amountToInput, currencyName, deviceCurrency, formatMoney, parseAmount } from '@/lib/currencies';
import { localDayKey } from '@/lib/dates';
import { EXPENSE_CATEGORIES, type Expense, type ExpenseCategory, type ExpenseInput } from '@/lib/expenses/api';

const LABEL_MAX = 120;
const FIRST_DAY = '2000-01-01';
/** Devises proposées en tête, après celle en cours et celle de l'appareil. */
const COMMON = ['EUR', 'CHF', 'GBP', 'USD', 'CAD'];

type Errors = Partial<Record<'amount' | 'category' | 'spentAt', string>>;

/**
 * Saisie d'une dépense : un montant, une catégorie, c'est tout ce qu'il faut. Après
 * l'enregistrement, l'animal et la date restent : une pile de tickets s'enchaîne.
 */
export default function ExpenseForm({
  animals,
  initial,
  defaultAnimalId = '',
  defaultCurrency,
  submitting,
  error,
  onSubmit,
  onCancel,
  onDelete,
}: {
  animals: Array<{ id: string; name: string }>;
  /** Dépense à modifier ; absente : nouvelle dépense. */
  initial?: Expense;
  defaultAnimalId?: string;
  defaultCurrency: string;
  submitting: boolean;
  error?: string;
  /** Rend `true` quand la dépense est enregistrée. */
  onSubmit: (input: ExpenseInput) => Promise<boolean>;
  onCancel?: () => void;
  onDelete?: () => void;
}) {
  const t = useTranslations('expenses');
  const common = useTranslations('common');
  const locale = useLocale();
  const formRef = useRef<HTMLFormElement>(null);
  const categoryId = useId();

  const [currencyChoice, setCurrencyChoice] = useState(initial?.currency ?? '');
  const currency = currencyChoice || defaultCurrency;
  const [amount, setAmount] = useState(initial ? amountToInput(initial.amountCents, initial.currency, locale) : '');
  const [category, setCategory] = useState<ExpenseCategory | ''>(initial?.category ?? '');
  const [animalChoice, setAnimalChoice] = useState<string | null>(initial ? (initial.animal?.id ?? '') : null);
  const animalId = animalChoice ?? defaultAnimalId;
  /** `null` : pas touchée, donc aujourd'hui. Vide pendant la frappe d'une date : la remplir effacerait le jour déjà tapé. */
  const [spentAt, setSpentAt] = useState<string | null>(initial?.spentAt ?? null);
  const [label, setLabel] = useState(initial?.label ?? '');
  const [errors, setErrors] = useState<Errors>({});
  const today = localDayKey(new Date());

  const { suggested, others } = useMemo(() => {
    // Le code seul en tête : la liste fermée reste étroite et lisible à côté du montant.
    const first = [...new Set([currency, deviceCurrency(locale), ...COMMON])];
    const rest = CURRENCY_CODES.filter((code) => !first.includes(code));
    return { suggested: first, others: rest.map((code) => ({ code, name: `${code} · ${currencyName(code, locale)}` })) };
  }, [currency, locale]);
  // Un animal archivé ou parti garde son nom dans ses dépenses passées.
  const animalOptions = initial?.animal && !animals.some((a) => a.id === initial.animal!.id) ? [...animals, initial.animal] : animals;

  const amountError = (code: 'empty' | 'unreadable' | 'decimals' | 'outOfBounds') =>
    t(`errors.${code}`, {
      example: amountToInput(CURRENCY_DECIMALS[currency] ? 1250 : 1200, currency, locale),
      count: CURRENCY_DECIMALS[currency] ?? 2,
      min: formatMoney(1, currency, locale),
      max: formatMoney(MAX_AMOUNT, currency, locale),
    });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found: Errors = {};
    const parsed = parseAmount(amount, currency, locale);
    if ('error' in parsed) found.amount = amountError(parsed.error);
    if (!category) found.category = t('errors.category');
    const day = spentAt ?? today;
    if (day < FIRST_DAY || day > today) found.spentAt = t('errors.date');
    setErrors(found);
    const first = (['amount', 'category', 'spentAt'] as const).find((key) => found[key]);
    if (first || 'error' in parsed || !category) {
      formRef.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
      return;
    }
    const saved = await onSubmit({ amountCents: parsed.cents, currency, category, spentAt: day, animalId: animalId || null, label: label.trim() || null });
    if (saved && !initial) {
      setAmount('');
      setCategory('');
      setLabel('');
    }
  };

  return (
    <form ref={formRef} onSubmit={(event) => void submit(event)} noValidate className="grid gap-5">
      <div className="grid grid-cols-[minmax(0,1fr)_6rem] items-start gap-3">
        <Field label={t('form.amount')} error={errors.amount}>
          <input
            name="amount"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            maxLength={16}
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setErrors((all) => ({ ...all, amount: undefined }));
            }}
            className="w-full font-mono text-h4"
          />
        </Field>
        <Field label={t('form.currency')}>
          <select name="currency" value={currency} onChange={(e) => setCurrencyChoice(e.target.value)} className="w-full truncate">
            <optgroup label={t('form.currencySuggested')}>
              {suggested.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </optgroup>
            <optgroup label={t('form.currencyAll')}>
              {others.map(({ code, name }) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </optgroup>
          </select>
        </Field>
      </div>

      <fieldset className="m-0 grid min-w-0 gap-1.5 border-0 p-0" aria-describedby={errors.category ? `${categoryId}-error` : undefined}>
        <legend className="mb-1.5 p-0 text-ui font-medium text-ink">{t('form.category')}</legend>
        <div className="flex flex-wrap gap-2">
          {EXPENSE_CATEGORIES.map((value) => (
            <label
              key={value}
              className={cx(
                'relative inline-flex min-h-11 cursor-pointer items-center rounded-control border px-3 text-ui transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent',
                category === value ? 'border-accent bg-accent text-on-accent' : 'border-line-field bg-surface text-ink hover:bg-sunken',
              )}
            >
              <input
                type="radio"
                name="category"
                value={value}
                checked={category === value}
                onChange={() => {
                  setCategory(value);
                  setErrors((all) => ({ ...all, category: undefined }));
                }}
                className="sr-only"
              />
              {t(`categories.${value}`)}
            </label>
          ))}
        </div>
        {errors.category ? (
          <p id={`${categoryId}-error`} className="m-0 text-meta font-medium text-danger">
            {errors.category}
          </p>
        ) : null}
      </fieldset>

      <div className="grid grid-cols-2 items-start gap-3">
        {animalOptions.length > 0 ? (
          <Field label={t('form.animal')}>
            <select name="animalId" value={animalId} onChange={(e) => setAnimalChoice(e.target.value)} className="w-full truncate">
              <option value="">{t('form.noAnimal')}</option>
              {animalOptions.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <Field label={t('form.date')} error={errors.spentAt} className="min-w-0">
          <input
            name="spentAt"
            type="date"
            min={FIRST_DAY}
            max={today}
            value={spentAt ?? today}
            onChange={(e) => {
              setSpentAt(e.target.value);
              setErrors((all) => ({ ...all, spentAt: undefined }));
            }}
            className="w-full min-w-0 tabular-nums"
          />
        </Field>
      </div>
      <Field label={t('form.label')}>
        <input name="label" type="text" autoComplete="off" maxLength={LABEL_MAX} value={label} onChange={(e) => setLabel(e.target.value)} className="w-full" />
      </Field>

      {error ? (
        <p role="alert" className="m-0 text-ui font-medium text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={submitting} className={initial ? undefined : 'w-full sm:w-auto'}>
          {initial ? common('save') : t('form.submit')}
        </Button>
        {onCancel ? (
          <Button variant="secondary" onClick={onCancel} disabled={submitting}>
            {common('cancel')}
          </Button>
        ) : null}
        {onDelete ? (
          <Button
            variant="quiet"
            onClick={onDelete}
            disabled={submitting}
            className="-ml-4 text-danger hover:not-disabled:bg-danger-soft sm:ml-auto"
            iconStart={<Trash2 size={18} strokeWidth={1.75} />}
          >
            {t('form.delete')}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
