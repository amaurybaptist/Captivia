'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Download } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import UndoToast from '@/components/UndoToast';
import CurrencyTotals from '@/components/expenses/CurrencyTotals';
import ExpenseForm from '@/components/expenses/ExpenseForm';
import ExpenseList from '@/components/expenses/ExpenseList';
import { dayToDate } from '@/components/expenses/shared';
import { GuestEntry } from '@/components/guest/GuestEntry';
import { Alert, Button, Card, EmptyState, Field, Modal, SectionHeader, Skeleton, SkeletonGroup, cx } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { deviceCurrency, formatMoney, storeCurrency, storedCurrency } from '@/lib/currencies';
import {
  EXPENSE_CATEGORIES,
  NO_ANIMAL,
  createExpense,
  deleteExpense,
  getExpensesSummary,
  listAllExpenses,
  listExpenses,
  matchesFilters,
  sortExpenses,
  updateExpense,
  type Expense,
  type ExpenseCategory,
  type ExpenseFilters,
  type ExpenseInput,
  type ExpensesSummary,
} from '@/lib/expenses/api';
import { expensesToCsv } from '@/lib/expenses/csv';
import { draftFor, type Draft } from '@/lib/new-id';
import { saveOrShareFile } from '@/lib/save-file';

interface NamedAnimal {
  id: string;
  name: string;
}

export default function ExpensesView({ initialAnimalId = '' }: { initialAnimalId?: string }) {
  const t = useTranslations();
  const x = useTranslations('expenses');
  const locale = useLocale();
  const { user, token, isLoading: authLoading } = useAuth();

  const [today, setToday] = useState(() => new Date());
  const thisYear = today.getFullYear();
  const [filters, setFilters] = useState<ExpenseFilters>({ year: thisYear, animalId: initialAnimalId, category: '' });
  // Page rouverte le lendemain : le mois et l'année en cours suivent le calendrier de la personne.
  useEffect(() => {
    const refresh = () => {
      const now = new Date();
      if (now.toDateString() === today.toDateString()) return;
      setToday(now);
      // Le 1er janvier, la page qui montrait l'année en cours passe à la nouvelle.
      if (now.getFullYear() !== today.getFullYear()) setFilters((all) => (all.year === today.getFullYear() ? { ...all, year: now.getFullYear() } : all));
    };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [today]);
  const monthOf = useCallback((year: number) => (year === thisYear ? today.getMonth() + 1 : 12), [thisYear, today]);

  const [animals, setAnimals] = useState<NamedAnimal[] | null>(null);
  /** Animaux rencontrés hors de la liste (archivés) : leur filtre garde un nom, même sur une année sans dépense. */
  const [others, setOthers] = useState<NamedAnimal[]>([]);
  /** La même dépense renvoyée après une réponse perdue garde son identifiant : pas de doublon. */
  const draft = useRef<Draft | null>(null);
  /** Chargement demandé, chargement affiché : une réponse d'un filtre quitté ne touche plus l'écran. */
  const asked = useRef(0);
  const shown = useRef(0);
  const totalsAsked = useRef(0);
  const [summary, setSummary] = useState<ExpensesSummary | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  /** Filtres des données affichées ; différents de `filters` pendant un chargement. */
  const [shownFor, setShownFor] = useState<ExpenseFilters | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);

  const [currency, setCurrency] = useState(() => storedCurrency());
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [message, setMessage] = useState('');
  const [editing, setEditing] = useState<Expense | null>(null);
  const [editError, setEditError] = useState('');
  const [removed, setRemoved] = useState<Expense | null>(null);
  const [listError, setListError] = useState('');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (authLoading || !token) return;
    let cancelled = false;
    api
      .getMyAnimals(token)
      .then((items) => {
        const current = (items as Array<NamedAnimal & { archivedAt?: string | null }>).filter((a) => !a.archivedAt);
        if (!cancelled) setAnimals(current.map(({ id, name }) => ({ id, name })));
      })
      .catch(() => undefined); // Sans la liste des animaux, une dépense se note quand même.
    return () => {
      cancelled = true;
    };
  }, [authLoading, token]);

  const filteredId = filters.animalId;
  useEffect(() => {
    if (!token || !animals || !filteredId || filteredId === NO_ANIMAL || [...animals, ...others].some((a) => a.id === filteredId)) return;
    let cancelled = false;
    api
      .getAnimal(filteredId, token)
      .then((data) => {
        const { id, name } = data as NamedAnimal;
        if (!cancelled) setOthers((all) => [...all, { id, name }]);
      })
      .catch((err) => {
        // Lien vers un animal qui n'est plus là : la page s'ouvre sans ce filtre.
        if (!cancelled && err instanceof ApiError && (err.status === 404 || err.status === 403)) setFilters((all) => ({ ...all, animalId: '' }));
      });
    return () => {
      cancelled = true;
    };
  }, [token, animals, others, filteredId]);

  useEffect(() => {
    if (authLoading || !token) return;
    let cancelled = false;
    const load = ++asked.current;
    totalsAsked.current += 1;
    Promise.all([getExpensesSummary(token, filters, monthOf(filters.year)), listExpenses(token, filters)])
      .then(([totals, page]) => {
        if (cancelled) return;
        shown.current = load;
        // L'envoi dont la réponse s'est perdue est dans la liste : une autre saisie ne doit pas le remplacer.
        if (draft.current && page.items.some((item) => item.id === draft.current?.id)) draft.current.stored = true;
        setSummary(totals);
        setExpenses(page.items);
        setCursor(page.nextCursor);
        setShownFor(filters);
        setFailed(false);
        // Nouvel appareil : la devise de la dernière dépense vaut mieux qu'une supposition.
        setCurrency((known) => known ?? page.items[0]?.currency ?? null);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, token, filters, monthOf, attempt]);

  if (!authLoading && !user) return <GuestEntry />;

  if (authLoading || (!summary && !failed)) {
    return (
      <div className="cv-container py-6 sm:py-8">
        <SkeletonGroup label={t('common.loading')} className="grid gap-6">
          <Skeleton width="45%" height={40} />
          <div className="grid gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
            <Skeleton shape="block" height={460} />
            <Skeleton shape="block" height={460} />
          </div>
        </SkeletonGroup>
      </div>
    );
  }

  const refreshTotals = async (load: number) => {
    if (!token) return;
    // Filtre changé pendant l'envoi, ou liste pas encore lue : tout est relu, une réponse partielle mélangerait deux listes.
    if (load !== asked.current || shown.current !== asked.current) return setAttempt((n) => n + 1);
    const request = ++totalsAsked.current;
    const totals = await getExpensesSummary(token, filters, monthOf(filters.year)).catch(() => null);
    if (request !== totalsAsked.current) return;
    if (totals) {
      setSummary(totals);
      setFailed(false);
    }
    // Un total périmé serait faux : mieux vaut le dire et proposer de recharger.
    else setFailed(true);
  };

  const put = (expense: Expense, load: number) => {
    if (load !== asked.current) return;
    setExpenses((all) => {
      const others = all.filter((item) => item.id !== expense.id);
      return matchesFilters(expense, filters) ? sortExpenses([expense, ...others]) : others;
    });
  };

  const add = async (input: ExpenseInput): Promise<boolean> => {
    if (!token) return false;
    setSubmitting(true);
    setFormError('');
    setMessage('');
    const load = asked.current;
    try {
      draft.current = draftFor(draft.current, JSON.stringify(input));
      const created = await createExpense(token, { ...input, id: draft.current.id });
      draft.current = null;
      put(created, load);
      setCurrency(created.currency);
      storeCurrency(created.currency);
      setMessage(
        x('form.saved', {
          amount: formatMoney(created.amountCents, created.currency, locale),
          date: new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(dayToDate(created.spentAt)),
        }),
      );
      await refreshTotals(load);
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) draft.current = null;
      setFormError(t(errorKey(err)));
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const saveEdit = async (input: ExpenseInput): Promise<boolean> => {
    if (!token || !editing) return false;
    setSubmitting(true);
    setEditError('');
    const load = asked.current;
    try {
      put(await updateExpense(token, editing.id, input), load);
      setEditing(null);
      await refreshTotals(load);
      return true;
    } catch (err) {
      setEditError(t(errorKey(err)));
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async (expense: Expense) => {
    if (!token) return;
    setEditing(null);
    setListError('');
    const load = asked.current;
    const drop = () => setExpenses((all) => all.filter((item) => item.id !== expense.id));
    drop();
    try {
      await deleteExpense(token, expense.id);
      // Une liste lue avant la suppression a pu la remettre entre-temps.
      drop();
      setRemoved(expense);
      await refreshTotals(load);
    } catch (err) {
      // Déjà supprimée (réponse perdue, autre appareil) : le résultat voulu est là.
      if (err instanceof ApiError && err.status === 404) {
        drop();
        setRemoved(expense);
        await refreshTotals(load);
        return;
      }
      put(expense, load);
      setListError(t(errorKey(err)));
    }
  };

  const undo = async () => {
    if (!token || !removed) return;
    const expense = removed;
    const { id, createdAt, amountCents, currency: code, category, spentAt, label, animal } = expense;
    setRemoved(null);
    setListError('');
    const load = asked.current;
    const input = { id, createdAt, amountCents, currency: code, category, spentAt, label };
    try {
      const restored = await createExpense(token, { ...input, animalId: animal?.id ?? null }).catch((err) => {
        // L'animal a été supprimé entre-temps : la dépense revient sans lui, comme les autres.
        if (animal && err instanceof ApiError && err.status === 404) return createExpense(token, { ...input, animalId: null });
        throw err;
      });
      put(restored, load);
      await refreshTotals(load);
    } catch (err) {
      // La dépense n'est pas perdue : « Rétablir » reste proposé, sans risque de doublon.
      setRemoved(expense);
      setListError(t(errorKey(err)));
    }
  };

  const loadMore = async () => {
    // Pendant un changement de filtre, le curseur est encore celui de l'ancienne liste.
    if (!token || !cursor || shown.current !== asked.current) return;
    setLoadingMore(true);
    setListError('');
    const load = asked.current;
    try {
      const page = await listExpenses(token, filters, { cursor });
      if (load !== asked.current) return;
      setExpenses((all) => sortExpenses([...all, ...page.items.filter((item) => !all.some((known) => known.id === item.id))]));
      setCursor(page.nextCursor);
    } catch (err) {
      if (load === asked.current) setListError(t(errorKey(err)));
    } finally {
      setLoadingMore(false);
    }
  };

  const exportCsv = async () => {
    if (!token) return;
    setExporting(true);
    setListError('');
    try {
      const all = await listAllExpenses(token, filters);
      const content = expensesToCsv(all, locale, {
        columns: {
          date: x('form.date'),
          amount: x('form.amount'),
          currency: x('form.currency'),
          category: x('form.category'),
          animal: x('export.animalColumn'),
          label: x('export.labelColumn'),
        },
        category: (category) => x(`categories.${category}`),
      });
      await saveOrShareFile(new Blob([content], { type: 'text/csv;charset=utf-8' }), `captivia-${x('export.fileName')}-${filters.year}.csv`, x('title'));
    } catch {
      setListError(x('errors.export'));
    } finally {
      setExporting(false);
    }
  };

  const loading = shownFor !== filters && !failed;
  // Le filtre choisi n'a pas pu être lu : la liste du précédent ne répond pas à la question posée.
  const listed = failed && shownFor !== filters ? [] : expenses;
  const years = [...new Set([thisYear, filters.year, ...(summary?.years ?? [])])].sort((a, b) => b - a);
  const currencies = summary?.currencies ?? [];
  const filtered = Boolean(filters.animalId || filters.category);
  const isNew = (summary?.years.length ?? 0) === 0;
  const known = [...(animals ?? []), ...others, ...expenses.flatMap((e) => (e.animal ? [e.animal] : []))];
  const filterAnimals = known.filter((animal, index) => known.findIndex((other) => other.id === animal.id) === index);
  // Une facture arrive parfois après l'archivage : venu de la fiche d'un animal archivé, on peut encore l'ajouter.
  const formAnimals = [...(animals ?? []), ...others.filter((a) => a.id === filters.animalId)];
  const defaultAnimalId = formAnimals.some((a) => a.id === filters.animalId) ? filters.animalId : !filters.animalId && formAnimals.length === 1 ? formAnimals[0].id : '';
  const select = (change: Partial<ExpenseFilters>) => {
    setMessage('');
    setFilters((all) => ({ ...all, ...change }));
  };

  return (
    <div className="cv-container grid gap-6 py-6 sm:py-8">
      <SectionHeader
        title={x('title')}
        description={x('lead')}
        actions={
          listed.length > 0 ? (
            <Button variant="secondary" loading={exporting} onClick={() => void exportCsv()} iconStart={<Download size={18} strokeWidth={1.75} />}>
              {x('export.action')}
            </Button>
          ) : undefined
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        <Card as="section" title={x('form.title')} titleId="new-expense-title" className="lg:sticky lg:top-6">
          <ExpenseForm
            animals={formAnimals}
            defaultAnimalId={defaultAnimalId}
            defaultCurrency={currency ?? deviceCurrency(locale)}
            submitting={submitting && !editing}
            error={formError}
            onSubmit={add}
          />
          <p role="status" className={cx('m-0 text-ui font-medium text-ok', message && 'mt-3')}>
            {message}
          </p>
        </Card>

        <div className={cx('grid min-w-0 gap-6 transition-opacity', loading && 'opacity-60')} aria-busy={loading}>
          {failed ? (
            <Alert
              severity="warning"
              title={x('errors.load')}
              action={
                <Button size="sm" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
                  {t('common.retry')}
                </Button>
              }
            >
              {t('apiErrors.unavailable')}
            </Alert>
          ) : null}
          {listError ? <Alert severity="warning" title={listError} /> : null}

          {isNew && !failed ? (
            <EmptyState headingLevel={2} title={x('list.emptyTitle')} benefit={x('list.emptyText')} />
          ) : (
            <>
              <fieldset className="m-0 grid min-w-0 grid-cols-[6rem_minmax(0,1fr)_minmax(0,1fr)] gap-2 border-0 p-0 sm:grid-cols-[8rem_minmax(0,1fr)_minmax(0,1fr)] sm:gap-3">
                <legend className="sr-only">{x('filters.legend')}</legend>
                <Field label={x('filters.year')}>
                  <select className="w-full" value={filters.year} onChange={(e) => select({ year: Number(e.target.value) })}>
                    {years.map((year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={x('filters.animal')}>
                  <select className="w-full truncate" value={filters.animalId} onChange={(e) => select({ animalId: e.target.value })}>
                    <option value="">{x('filters.allAnimals')}</option>
                    {filterAnimals.map((animal) => (
                      <option key={animal.id} value={animal.id}>
                        {animal.name}
                      </option>
                    ))}
                    <option value={NO_ANIMAL}>{x('filters.noAnimal')}</option>
                  </select>
                </Field>
                <Field label={x('filters.category')}>
                  <select className="w-full truncate" value={filters.category} onChange={(e) => select({ category: e.target.value as ExpenseCategory | '' })}>
                    <option value="">{x('filters.allCategories')}</option>
                    {EXPENSE_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {x(`categories.${category}`)}
                      </option>
                    ))}
                  </select>
                </Field>
              </fieldset>

              {!failed && currencies.length === 0 ? (
                <EmptyState
                  headingLevel={2}
                  title={filtered ? x('list.noMatch') : x('totals.noneInYear', { year: filters.year })}
                  benefit={x('list.emptyText')}
                  action={
                    filtered ? (
                      <Button variant="secondary" size="sm" onClick={() => select({ animalId: '', category: '' })}>
                        {x('filters.reset')}
                      </Button>
                    ) : undefined
                  }
                />
              ) : null}

              {!failed && summary
                ? currencies.map((item) => (
                    <CurrencyTotals
                      key={item.currency}
                      summary={item}
                      year={summary.year}
                      month={summary.month}
                      current={summary.year === thisYear}
                      named={currencies.length > 1}
                      breakdown={!filters.category}
                    />
                  ))
                : null}
              {currencies.length > 1 && !failed ? <p className="m-0 text-ui text-ink-2">{x('totals.separate')}</p> : null}

              {listed.length > 0 ? (
                <Card as="section" title={x('list.title')} titleId="expenses-list-title">
                  <ExpenseList
                    expenses={listed}
                    currencies={failed ? [] : currencies}
                    onOpen={(expense) => {
                      setEditError('');
                      setEditing(expense);
                    }}
                  />
                  {cursor ? (
                    <Button variant="secondary" className="mt-4" loading={loadingMore} disabled={loading} onClick={() => void loadMore()}>
                      {t('common.loadMore')}
                    </Button>
                  ) : null}
                </Card>
              ) : null}
            </>
          )}
        </div>
      </div>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={x('form.editTitle')} dismissible={!submitting} closeOnOverlayClick={false}>
        {editing ? (
          <ExpenseForm
            key={editing.id}
            animals={formAnimals}
            initial={editing}
            defaultCurrency={editing.currency}
            submitting={submitting}
            error={editError}
            onSubmit={saveEdit}
            onCancel={() => setEditing(null)}
            onDelete={() => void remove(editing)}
          />
        ) : null}
      </Modal>
      <div role="status">{removed ? <UndoToast key={removed.id} message={x('list.deleted')} actionLabel={x('list.undo')} onUndo={() => void undo()} onClose={() => setRemoved(null)} /> : null}</div>
    </div>
  );
}
