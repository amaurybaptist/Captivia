/** Dépenses : appels `/users/me/expenses`. Les totaux viennent de l'API, un par devise. */
import { request } from '@/lib/api';
import { API_URL } from '@/lib/config';

export const EXPENSE_CATEGORIES = ['food', 'vet', 'medication', 'equipment', 'grooming', 'insurance', 'boarding', 'other'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/** Filtre « sans animal » : dépenses communes. */
export const NO_ANIMAL = 'none';

export interface Expense {
  id: string;
  category: ExpenseCategory;
  amountCents: number;
  currency: string;
  /** Jour civil `YYYY-MM-DD`, sans heure ni fuseau. */
  spentAt: string;
  label: string | null;
  createdAt: string;
  animal: { id: string; name: string } | null;
}

export interface ExpenseInput {
  /** Choisi par l'appareil : le même envoi répété ne crée qu'une dépense. */
  id?: string;
  /** Seulement pour rétablir une dépense supprimée à sa place dans la liste. */
  createdAt?: string;
  amountCents: number;
  currency: string;
  category: ExpenseCategory;
  spentAt: string;
  animalId: string | null;
  label: string | null;
}

export interface ExpenseFilters {
  year: number;
  /** Identifiant d'un animal, `NO_ANIMAL`, ou vide. */
  animalId: string;
  category: ExpenseCategory | '';
}

export interface CurrencySummary {
  currency: string;
  yearCents: number;
  count: number;
  monthCents: number;
  twelveMonthsCents: number;
  byCategory: Array<{ category: ExpenseCategory; cents: number; count: number }>;
  months: Array<{ month: string; cents: number }>;
}

export interface ExpensesSummary {
  year: number;
  month: number;
  /** Années où il y a au moins une dépense. */
  years: number[];
  currencies: CurrencySummary[];
}

interface ExpensesPage {
  items: Expense[];
  nextCursor: string | null;
}

export const EXPORT_PAGE = 200;

const BASE = `${API_URL}/users/me/expenses`;
const headers = (token: string) => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });

const filterQuery = ({ year, animalId, category }: Partial<ExpenseFilters>) => ({
  ...(year ? { year: String(year) } : {}),
  ...(animalId ? { animalId } : {}),
  ...(category ? { category } : {}),
});

export function listExpenses(token: string, filters: Partial<ExpenseFilters>, { limit, cursor }: { limit?: number; cursor?: string | null } = {}) {
  const query = new URLSearchParams({ ...filterQuery(filters), ...(limit ? { limit: String(limit) } : {}), ...(cursor ? { cursor } : {}) });
  return request<ExpensesPage>(`${BASE}?${query}`, { headers: headers(token) });
}

/** `month` (1 à 12) : dernier des douze mois rendus, selon le calendrier de l'appareil. */
export function getExpensesSummary(token: string, filters: Partial<ExpenseFilters>, month: number) {
  const query = new URLSearchParams({ ...filterQuery(filters), month: String(month) });
  return request<ExpensesSummary>(`${BASE}/summary?${query}`, { headers: headers(token) });
}

/** Toutes les dépenses filtrées, page après page (export). */
export async function listAllExpenses(token: string, filters: Partial<ExpenseFilters>): Promise<Expense[]> {
  const all: Expense[] = [];
  let cursor: string | null = null;
  do {
    const page: ExpensesPage = await listExpenses(token, filters, { limit: EXPORT_PAGE, cursor });
    all.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return all;
}

export const createExpense = (token: string, input: ExpenseInput) =>
  request<Expense>(BASE, { method: 'POST', headers: headers(token), body: JSON.stringify(input) });

export const updateExpense = (token: string, id: string, input: Partial<ExpenseInput>) =>
  request<Expense>(`${BASE}/${encodeURIComponent(id)}`, { method: 'PATCH', headers: headers(token), body: JSON.stringify(input) });

export const deleteExpense = (token: string, id: string) => request<void>(`${BASE}/${encodeURIComponent(id)}`, { method: 'DELETE', headers: headers(token) });

/** Ordre de l'API : jour le plus récent d'abord, puis dernière saisie. */
export const sortExpenses = (list: Expense[]) =>
  [...list].sort((a, b) => b.spentAt.localeCompare(a.spentAt) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));

/** La dépense fait-elle partie de ce que montrent ces filtres ? */
export const matchesFilters = (expense: Expense, { year, animalId, category }: ExpenseFilters) =>
  expense.spentAt.startsWith(`${year}-`) &&
  (!category || expense.category === category) &&
  (!animalId || (animalId === NO_ANIMAL ? expense.animal === null : expense.animal?.id === animalId));
