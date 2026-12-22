import { listAllExpenses, matchesFilters, sortExpenses, type Expense } from '../api';
import { expensesToCsv, type CsvLabels } from '../csv';

const expense = (change: Partial<Expense> = {}): Expense => ({
  id: 'e1', category: 'food', amountCents: 123456, currency: 'EUR', spentAt: '2026-03-05', label: 'Croquettes', createdAt: '2026-03-05T10:00:00Z', animal: { id: 'a1', name: 'Moka' }, ...change,
});
const labels: CsvLabels = {
  columns: { date: 'Date', amount: 'Montant', currency: 'Devise', category: 'Catégorie', animal: 'Animal', label: 'Libellé' },
  category: (c) => ({ food: 'Alimentation' })[c as 'food'] ?? c,
};

describe('export CSV', () => {
  it('français : marque UTF-8, points-virgules, virgule décimale sans séparateur de milliers', () => {
    expect(expensesToCsv([expense()], 'fr', labels)).toBe(
      '\uFEFF"Date";"Montant";"Devise";"Catégorie";"Animal";"Libellé"\r\n2026-03-05;1234,56;EUR;"Alimentation";"Moka";"Croquettes"\r\n',
    );
  });

  it('anglais : virgules et point décimal', () => {
    expect(expensesToCsv([expense()], 'en', labels).split('\r\n')[1]).toBe('2026-03-05,1234.56,EUR,"Alimentation","Moka","Croquettes"');
  });

  it('guillemets, séparateurs et retours à la ligne ne cassent pas une ligne', () => {
    const csv = expensesToCsv([expense({ label: 'Sac "XL"; 12 kg\nbio' })], 'fr', labels);
    expect(csv).toContain('"Sac ""XL""; 12 kg\nbio"');
  });

  it.each(['=1+1', '+33 6', '-20 %', '@SOMME(A1)', '  =1+1', '\t=1+1', '＝1+1', '=HYPERLINK("http://x")'])('« %s » reste du texte, dans le libellé comme dans le nom de l’animal', (text) => {
    const quoted = `"'${text.replace(/"/g, '""')}"`;
    expect(expensesToCsv([expense({ label: text })], 'fr', labels)).toContain(quoted);
    expect(expensesToCsv([expense({ animal: { id: 'a', name: text } })], 'fr', labels)).toContain(quoted);
  });

  it('un libellé ordinaire n’est pas modifié ; sans animal ni libellé, la cellule est vide', () => {
    const csv = expensesToCsv([expense({ label: 'Anti-puces = 2 mois' }), expense({ label: null, animal: null })], 'fr', labels);
    expect(csv).toContain('"Anti-puces = 2 mois"');
    expect(csv).toMatch(/"Alimentation";"";""\r\n$/);
  });
});

describe('filtres et ordre', () => {
  const all = { year: 2026, animalId: '', category: '' } as const;
  it('une dépense ajoutée n’apparaît que si les filtres la montrent', () => {
    expect(matchesFilters(expense(), all)).toBe(true);
    expect(matchesFilters(expense({ spentAt: '2025-12-31' }), all)).toBe(false);
    expect(matchesFilters(expense(), { ...all, animalId: 'a1', category: 'food' })).toBe(true);
    expect(matchesFilters(expense(), { ...all, animalId: 'none' })).toBe(false);
    expect(matchesFilters(expense({ animal: null }), { ...all, animalId: 'none' })).toBe(true);
    expect(matchesFilters(expense(), { ...all, category: 'vet' })).toBe(false);
  });

  it('jour le plus récent d’abord, puis dernière saisie', () => {
    const sorted = sortExpenses([
      expense({ id: 'ancien', spentAt: '2026-01-01' }),
      expense({ id: 'matin', spentAt: '2026-02-01', createdAt: '2026-02-01T08:00:00Z' }),
      expense({ id: 'soir', spentAt: '2026-02-01', createdAt: '2026-02-01T20:00:00Z' }),
    ]);
    expect(sorted.map((e) => e.id)).toEqual(['soir', 'matin', 'ancien']);
  });

  it('l’export suit les pages jusqu’au bout, avec les filtres', async () => {
    const reply = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) } as Response);
    const fetchMock = jest.spyOn(globalThis, 'fetch' as never) as unknown as jest.Mock;
    fetchMock.mockImplementationOnce(() => reply({ items: [expense()], nextCursor: 'c1' })).mockImplementationOnce(() => reply({ items: [expense({ id: 'e2' })], nextCursor: null }));
    await expect(listAllExpenses('jeton', { year: 2026, category: 'vet' })).resolves.toHaveLength(2);
    const [first, second] = fetchMock.mock.calls.map(([url]) => new URL(String(url)).searchParams);
    expect([first.get('year'), first.get('category'), first.get('cursor')]).toEqual(['2026', 'vet', null]);
    expect(second.get('cursor')).toBe('c1');
    fetchMock.mockRestore();
  });
});
