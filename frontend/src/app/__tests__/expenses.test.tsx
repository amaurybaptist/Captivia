import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/fr.json';

jest.unmock('next-intl');

const mockSession: { user: object | null; token: string | null; isLoading: boolean } = { user: { id: 'u1' }, token: 'jeton', isLoading: false };
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => mockSession }));
jest.mock('@/components/guest/GuestEntry', () => ({ GuestEntry: () => <p>Entrée</p> }));
jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: { getMyAnimals: jest.fn(), getAnimal: jest.fn() } }));
jest.mock('@/lib/expenses/api', () => ({
  ...jest.requireActual('@/lib/expenses/api'),
  getExpensesSummary: jest.fn(),
  listExpenses: jest.fn(),
  listAllExpenses: jest.fn(),
  createExpense: jest.fn(),
  updateExpense: jest.fn(),
  deleteExpense: jest.fn(),
}));
jest.mock('@/lib/save-file', () => ({ saveOrShareFile: jest.fn() }));

import { ApiError, api } from '@/lib/api';
import * as expensesApi from '@/lib/expenses/api';
import type { CurrencySummary, Expense } from '@/lib/expenses/api';
import { saveOrShareFile } from '@/lib/save-file';
import AnimalExpensesLink from '@/components/expenses/AnimalExpensesLink';
import ExpensesView from '../[locale]/(app)/depenses/ExpensesView';

const mocked = expensesApi as unknown as Record<'getExpensesSummary' | 'listExpenses' | 'listAllExpenses' | 'createExpense' | 'updateExpense' | 'deleteExpense', jest.Mock>;
const getMyAnimals = api.getMyAnimals as jest.Mock;
const getAnimal = api.getAnimal as jest.Mock;

const YEAR = new Date().getFullYear();
const MONTH = String(new Date().getMonth() + 1).padStart(2, '0');
const expense = (change: Partial<Expense> = {}): Expense => ({
  id: 'e1', category: 'food', amountCents: 4590, currency: 'EUR', spentAt: `${YEAR}-${MONTH}-01`, label: 'Croquettes 12 kg', createdAt: '2026-01-01T10:00:00Z', animal: { id: 'a1', name: 'Moka' }, ...change,
});
const totals = (currency: string, yearCents: number): CurrencySummary => ({
  currency,
  yearCents,
  count: 1,
  monthCents: yearCents,
  twelveMonthsCents: yearCents,
  byCategory: [{ category: 'food', cents: yearCents, count: 1 }],
  months: Array.from({ length: 12 }, (_, i) => {
    const date = new Date(YEAR, Number(MONTH) - 12 + i, 15);
    return { month: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`, cents: i === 11 ? yearCents : 0 };
  }),
});
const setup = (items: Expense[], currencies: CurrencySummary[] = items.length ? [totals('EUR', 4590)] : []) => {
  mocked.getExpensesSummary.mockResolvedValue({ year: YEAR, month: Number(MONTH), years: items.length ? [YEAR] : [], currencies });
  mocked.listExpenses.mockResolvedValue({ items, nextCursor: null });
};
const show = (node = <ExpensesView />) =>
  render(
    <NextIntlClientProvider locale="fr" messages={messages} timeZone="Europe/Paris">
      {node}
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  jest.resetAllMocks();
  localStorage.clear();
  mockSession.user = { id: 'u1' };
  getMyAnimals.mockResolvedValue([{ id: 'a1', name: 'Moka' }, { id: 'a2', name: 'Kaa' }]);
});

describe('page Dépenses', () => {
  it('sans session : l’entrée de l’app', () => {
    mockSession.user = null;
    show();
    expect(screen.getByText('Entrée')).toBeInTheDocument();
  });

  it('ajout rapide : un montant et une catégorie suffisent ; le formulaire est prêt pour la suivante', async () => {
    setup([]);
    mocked.createExpense.mockResolvedValue(expense({ category: 'vet', amountCents: 6500, label: null, animal: null }));
    show();
    expect(await screen.findByText('Aucune dépense pour l’instant')).toBeInTheDocument();
    setup([expense({ category: 'vet', amountCents: 6500 })], [totals('EUR', 6500)]);

    fireEvent.change(screen.getByLabelText('Montant'), { target: { value: '65' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Vétérinaire' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter la dépense' }));

    await waitFor(() =>
      expect(mocked.createExpense).toHaveBeenCalledWith('jeton', {
        amountCents: 6500,
        currency: expect.stringMatching(/^[A-Z]{3}$/),
        category: 'vet',
        spentAt: expect.stringMatching(new RegExp(`^${YEAR}-`)),
        animalId: null,
        label: null,
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      }),
    );
    expect(await screen.findByText(/C’est noté\s: 65,00\s€/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Montant')).toHaveValue(''));
    expect(screen.getByRole('radio', { name: 'Vétérinaire' })).not.toBeChecked();
    expect(localStorage.getItem('captivia.currency')).toBe('EUR');
    // Les totaux viennent de l'API, redemandés après l'ajout.
    expect((await screen.findAllByText(/65,00\s€/)).length).toBeGreaterThan(1);
  });

  it('montant illisible, catégorie absente : rien n’est envoyé et le montant prend le focus', async () => {
    setup([]);
    show();
    fireEvent.change(await screen.findByLabelText('Montant'), { target: { value: 'douze' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter la dépense' }));
    expect(screen.getByLabelText('Montant')).toHaveFocus();
    expect(screen.getByLabelText('Montant')).toHaveAccessibleDescription(/ne se lit pas/);
    expect(screen.getByText('Choisissez une catégorie.')).toBeInTheDocument();
    expect(mocked.createExpense).not.toHaveBeenCalled();
  });

  it('deux devises : un bloc et un total chacune, jamais de somme', async () => {
    setup([expense(), expense({ id: 'e2', currency: 'CHF', amountCents: 1000 })], [totals('EUR', 4590), totals('CHF', 1000)]);
    show();
    const euro = await screen.findByRole('region', { name: 'Euro' });
    const franc = screen.getByRole('region', { name: 'Franc suisse' });
    expect(within(euro).getAllByText(/^45,90\s€$/).length).toBeGreaterThan(0);
    expect(within(franc).getAllByText(/^10,00\sCHF$/).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/55,90/);
    expect(within(euro).getByRole('slider')).toHaveAttribute('aria-valuetext', expect.stringMatching(/45,90\s€$/));
  });

  it('les filtres interrogent l’API ; année passée : douze mois jusqu’à décembre', async () => {
    setup([expense()]);
    mocked.getExpensesSummary.mockResolvedValue({ year: YEAR, month: Number(MONTH), years: [YEAR, YEAR - 1], currencies: [totals('EUR', 4590)] });
    show();
    fireEvent.change(await screen.findByLabelText('Année'), { target: { value: String(YEAR - 1) } });
    fireEvent.change(screen.getByLabelText('Animaux'), { target: { value: 'none' } });
    const filters = { year: YEAR - 1, animalId: 'none', category: '' };
    await waitFor(() => expect(mocked.getExpensesSummary).toHaveBeenLastCalledWith('jeton', filters, 12));
    expect(mocked.listExpenses).toHaveBeenLastCalledWith('jeton', filters);
  });

  it('depuis la fiche d’un animal : ses dépenses sont filtrées et l’ajout le vise', async () => {
    setup([expense()]);
    show(<ExpensesView initialAnimalId="a2" />);
    await waitFor(() => expect(mocked.listExpenses).toHaveBeenCalledWith('jeton', expect.objectContaining({ animalId: 'a2' })));
    await waitFor(() => expect(screen.getByLabelText('Animal (facultatif)')).toHaveValue('a2'));
  });

  it('lien vers un animal disparu : la page s’ouvre sans ce filtre', async () => {
    setup([expense()]);
    getAnimal.mockRejectedValue(new ApiError(404, 'Animal not found'));
    show(<ExpensesView initialAnimalId="parti" />);
    await waitFor(() => expect(mocked.listExpenses).toHaveBeenLastCalledWith('jeton', expect.objectContaining({ animalId: '' })));
    expect(await screen.findByText('Croquettes 12 kg')).toBeInTheDocument();
    expect(screen.getByLabelText('Animaux')).toHaveValue('');
  });

  it('animal archivé, hors de la liste : son filtre garde son nom et une facture s’ajoute encore', async () => {
    setup([expense()]);
    getAnimal.mockResolvedValue({ id: 'a3', name: 'Pixel' });
    show(<ExpensesView initialAnimalId="a3" />);
    await waitFor(() => expect(screen.getByLabelText('Animaux')).toHaveDisplayValue('Pixel'));
    expect(screen.getByLabelText('Animal (facultatif)')).toHaveDisplayValue('Pixel');
  });

  it('réponse perdue : le second envoi porte le même identifiant', async () => {
    setup([expense()]);
    mocked.createExpense.mockRejectedValueOnce(new Error('délai dépassé')).mockResolvedValue(expense({ id: 'e2' }));
    show();
    fireEvent.change(await screen.findByLabelText('Montant'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Alimentation' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter la dépense' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter la dépense' }));
    await waitFor(() => expect(mocked.createExpense).toHaveBeenCalledTimes(2));
    const [first, second] = mocked.createExpense.mock.calls.map(([, input]) => input.id);
    expect(second).toBe(first);
    expect(await screen.findByText(/C’est noté/)).toBeInTheDocument();
  });

  const fill = (amount: string, category: string) => {
    fireEvent.change(screen.getByLabelText('Montant'), { target: { value: amount } });
    fireEvent.click(screen.getByRole('radio', { name: category }));
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter la dépense' }));
  };
  /** Promesse résolue à la main : la réponse arrive quand le test le décide. */
  const later = <T,>() => {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((done) => (resolve = done));
    return { promise, resolve };
  };

  it('réponse perdue, puis la liste montre la dépense : la saisie suivante ne la remplace pas', async () => {
    setup([expense()]);
    let lost = '';
    mocked.createExpense.mockImplementationOnce(async (_t, input) => {
      lost = input.id;
      throw new Error('délai dépassé');
    });
    show();
    await screen.findByText('Croquettes 12 kg');
    fill('12', 'Alimentation');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    setup([expense({ id: lost, amountCents: 1200, label: 'Déjà là' }), expense()]);
    fireEvent.change(screen.getByLabelText('Catégories'), { target: { value: 'food' } });
    await screen.findByText('Déjà là');
    mocked.createExpense.mockResolvedValue(expense({ id: 'e3' }));
    fill('300', 'Vétérinaire');
    await waitFor(() => expect(mocked.createExpense).toHaveBeenCalledTimes(2));
    expect(mocked.createExpense.mock.calls[1][1].id).not.toBe(lost);
  });

  it('réponse perdue, puis la liste montre la dépense : la même saisie renvoyée ne crée pas de doublon', async () => {
    setup([expense()]);
    const failure = later<never>();
    let sent = '';
    mocked.createExpense.mockImplementationOnce((_t, input) => {
      sent = input.id;
      return failure.promise.then(() => Promise.reject(new Error('délai dépassé')));
    });
    show();
    await screen.findByText('Croquettes 12 kg');
    fill('12', 'Alimentation');
    // La liste relue pendant l'envoi contient déjà la dépense ; la réponse, elle, se perd.
    setup([expense({ id: sent, label: 'Déjà là' })]);
    fireEvent.change(screen.getByLabelText('Catégories'), { target: { value: 'food' } });
    await screen.findByText('Déjà là');
    await act(async () => failure.resolve(undefined as never));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    mocked.createExpense.mockResolvedValue(expense({ id: sent }));
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter la dépense' }));
    await waitFor(() => expect(mocked.createExpense).toHaveBeenCalledTimes(2));
    expect(mocked.createExpense.mock.calls[1][1].id).toBe(sent);
  });

  it('supprimer pendant un changement de filtre : la liste lue avant la suppression ne ramène pas la ligne', async () => {
    setup([expense()]);
    show();
    const row = await screen.findByRole('button', { name: /Modifier la dépense Croquettes/ });
    const list = later<{ items: Expense[]; nextCursor: null }>();
    const gone = later<void>();
    mocked.listExpenses.mockReturnValueOnce(list.promise);
    mocked.deleteExpense.mockReturnValue(gone.promise);
    fireEvent.change(screen.getByLabelText('Catégories'), { target: { value: 'food' } });
    fireEvent.click(row);
    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer la dépense' }));
    await act(async () => list.resolve({ items: [expense()], nextCursor: null }));
    await act(async () => gone.resolve());
    expect(await screen.findByRole('button', { name: 'Rétablir' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Modifier la dépense Croquettes/ })).toBeNull();
  });

  it('« Voir plus » attend la fin d’un changement de filtre : jamais l’ancien curseur avec le nouveau filtre', async () => {
    setup([expense()]);
    mocked.listExpenses.mockResolvedValueOnce({ items: [expense()], nextCursor: 'ancien' });
    show();
    const more = await screen.findByRole('button', { name: messages.common.loadMore });
    mocked.listExpenses.mockReturnValue(new Promise(() => undefined));
    fireEvent.change(screen.getByLabelText('Catégories'), { target: { value: 'food' } });
    fireEvent.click(more);
    await waitFor(() => expect(mocked.listExpenses).toHaveBeenCalledTimes(2));
    expect(more).toBeDisabled();
    expect(mocked.listExpenses.mock.calls.every(([, , page]) => !page?.cursor)).toBe(true);
  });

  it('« Voir plus » arrivé après un changement de filtre : il ne se mêle pas à la nouvelle liste', async () => {
    setup([expense()]);
    mocked.listExpenses.mockResolvedValue({ items: [expense()], nextCursor: 'c1' });
    show();
    const more = later<{ items: Expense[]; nextCursor: string | null }>();
    const button = await screen.findByRole('button', { name: messages.common.loadMore });
    mocked.listExpenses.mockReturnValueOnce(more.promise);
    fireEvent.click(button);
    mocked.listExpenses.mockResolvedValue({ items: [expense({ id: 'v', label: 'Vaccin', category: 'vet' })], nextCursor: null });
    fireEvent.change(screen.getByLabelText('Catégories'), { target: { value: 'vet' } });
    await screen.findByText('Vaccin');
    await act(async () => more.resolve({ items: [expense({ id: 'z', label: 'Ancienne page' })], nextCursor: 'c2' }));
    expect(screen.queryByText('Ancienne page')).toBeNull();
    expect(screen.queryByRole('button', { name: messages.common.loadMore })).toBeNull();
  });

  it('ajout confirmé après un changement de filtre : liste et totaux sont relus, jamais ceux de l’ancien filtre', async () => {
    setup([expense()]);
    show();
    await screen.findByText('Croquettes 12 kg');
    const answer = later<Expense>();
    mocked.createExpense.mockReturnValue(answer.promise);
    fill('12', 'Alimentation');
    fireEvent.change(screen.getByLabelText('Catégories'), { target: { value: 'vet' } });
    await waitFor(() => expect(mocked.listExpenses).toHaveBeenCalledTimes(2));
    await act(async () => answer.resolve(expense({ id: 'e2' })));
    await waitFor(() => expect(mocked.listExpenses).toHaveBeenCalledTimes(3));
    expect(mocked.getExpensesSummary.mock.calls.slice(1).every(([, asked]) => asked.category === 'vet')).toBe(true);
  });

  it('filtre dont la lecture échoue : la liste du précédent ne s’affiche pas à sa place', async () => {
    setup([expense()]);
    show();
    await screen.findByText('Croquettes 12 kg');
    mocked.listExpenses.mockRejectedValue(new Error('hors ligne'));
    fireEvent.change(screen.getByLabelText('Catégories'), { target: { value: 'vet' } });
    expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(screen.queryByText('Croquettes 12 kg')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Exporter en CSV' })).toBeNull();
  });

  it('date vidée pendant la frappe : elle reste vide, et n’est pas envoyée comme si c’était aujourd’hui', async () => {
    setup([]);
    show();
    const date = await screen.findByLabelText('Date');
    fireEvent.change(date, { target: { value: '' } });
    expect(date).toHaveValue('');
    fill('12', 'Alimentation');
    expect(date).toHaveAccessibleDescription(/Choisissez un jour/);
    expect(mocked.createExpense).not.toHaveBeenCalled();
  });

  it('animal archivé : il n’est pas proposé pour une nouvelle dépense', async () => {
    getMyAnimals.mockResolvedValue([{ id: 'a1', name: 'Moka' }, { id: 'a2', name: 'Kaa', archivedAt: '2026-01-01T00:00:00Z' }]);
    setup([expense()]);
    show();
    await waitFor(() => expect(screen.getByLabelText('Animal (facultatif)')).toHaveValue('a1'));
    expect(within(screen.getByLabelText('Animal (facultatif)')).queryByText('Kaa')).toBeNull();
  });

  it('rétablir quand l’animal vient d’être supprimé : la dépense revient sans lui', async () => {
    setup([expense()]);
    mocked.deleteExpense.mockResolvedValue(undefined);
    mocked.createExpense.mockRejectedValueOnce(new ApiError(404, 'Animal not found')).mockResolvedValue(expense({ animal: null }));
    show();
    fireEvent.click(await screen.findByRole('button', { name: /Modifier la dépense Croquettes/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer la dépense' }));
    const undo = await screen.findByRole('button', { name: 'Rétablir' });
    fireEvent.click(undo);
    await waitFor(() => expect(mocked.createExpense).toHaveBeenLastCalledWith('jeton', expect.objectContaining({ id: 'e1', animalId: null })));
    expect(await screen.findByRole('button', { name: /Modifier la dépense Croquettes/ })).toBeInTheDocument();
  });

  it('modifier : la ligne ouvre la dépense, le montant se relit, l’animal se retire', async () => {
    setup([expense()]);
    mocked.updateExpense.mockResolvedValue(expense({ amountCents: 5000, animal: null }));
    show();
    fireEvent.click(await screen.findByRole('button', { name: /Modifier la dépense Croquettes/ }));
    const dialog = await screen.findByRole('dialog');
    const amount = within(dialog).getByLabelText('Montant');
    expect(amount).toHaveValue('45,90');
    fireEvent.change(amount, { target: { value: '50' } });
    fireEvent.change(within(dialog).getByLabelText('Animal (facultatif)'), { target: { value: '' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(mocked.updateExpense).toHaveBeenCalledWith('jeton', 'e1', expect.objectContaining({ amountCents: 5000, currency: 'EUR', animalId: null })));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('supprimer puis rétablir : la même dépense revient', async () => {
    setup([expense()]);
    mocked.deleteExpense.mockResolvedValue(undefined);
    mocked.createExpense.mockResolvedValue(expense());
    show();
    fireEvent.click(await screen.findByRole('button', { name: /Modifier la dépense Croquettes/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer la dépense' }));
    await waitFor(() => expect(mocked.deleteExpense).toHaveBeenCalledWith('jeton', 'e1'));
    fireEvent.click(await screen.findByRole('button', { name: 'Rétablir' }));
    await waitFor(() =>
      expect(mocked.createExpense).toHaveBeenCalledWith('jeton', { id: 'e1', createdAt: '2026-01-01T10:00:00Z', amountCents: 4590, currency: 'EUR', category: 'food', spentAt: `${YEAR}-${MONTH}-01`, label: 'Croquettes 12 kg', animalId: 'a1' }),
    );
    expect(await screen.findByRole('button', { name: /Modifier la dépense Croquettes/ })).toBeInTheDocument();
  });

  it('suppression refusée : la ligne revient, avec un message', async () => {
    setup([expense()]);
    mocked.deleteExpense.mockRejectedValue(new ApiError(500, 'Internal'));
    show();
    fireEvent.click(await screen.findByRole('button', { name: /Modifier la dépense Croquettes/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer la dépense' }));
    expect(await screen.findByRole('button', { name: /Modifier la dépense Croquettes/ })).toBeInTheDocument();
    expect(screen.queryByText('Internal')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rétablir' })).toBeNull();
  });

  it('export : toutes les dépenses filtrées, dans un fichier nommé d’après l’année', async () => {
    setup([expense()]);
    mocked.listAllExpenses.mockResolvedValue([expense(), expense({ id: 'e2', label: '=1+1' })]);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Exporter en CSV' }));
    await waitFor(() => expect(saveOrShareFile).toHaveBeenCalled());
    const [blob, fileName] = (saveOrShareFile as jest.Mock).mock.calls[0] as [Blob, string];
    const content = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(blob);
    });
    expect(fileName).toBe(`captivia-depenses-${YEAR}.csv`);
    expect(content).toContain(`"Date";"Montant";"Devise";"Catégorie";"Animal";"Libellé"`);
    expect(content).toContain(`"'=1+1"`);
  });

  it('service indisponible : on peut réessayer', async () => {
    mocked.getExpensesSummary.mockRejectedValueOnce(new Error('hors ligne'));
    mocked.listExpenses.mockResolvedValue({ items: [expense()], nextCursor: null });
    show();
    const retry = await screen.findByRole('button', { name: 'Réessayer' });
    setup([expense()]);
    fireEvent.click(retry);
    expect(await screen.findByText('Croquettes 12 kg')).toBeInTheDocument();
  });
});

describe('fiche animal : accès aux dépenses', () => {
  it('total de l’année par devise, et lien filtré', async () => {
    setup([expense()], [totals('EUR', 4590), totals('CHF', 1000)]);
    show(<AnimalExpensesLink animalId="a1" name="Moka" />);
    expect(await screen.findByText(/45,90\s€ · 10,00\sCHF/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir et ajouter' })).toHaveAttribute('href', '/depenses?animal=a1');
    expect(mocked.getExpensesSummary).toHaveBeenCalledWith('jeton', { animalId: 'a1', year: YEAR }, Number(MONTH));
  });

  it('service indisponible : la carte garde son lien', async () => {
    mocked.getExpensesSummary.mockRejectedValue(new Error('hors ligne'));
    show(<AnimalExpensesLink animalId="a1" name="Moka" />);
    expect(await screen.findByText(/ce que coûte Moka/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Noter une dépense' })).toBeInTheDocument();
  });
});
