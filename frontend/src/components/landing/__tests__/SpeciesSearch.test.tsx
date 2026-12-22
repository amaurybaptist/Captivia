import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

const searchSpecies = jest.fn();
jest.mock('@/lib/api', () => ({
  api: { searchSpecies: (...args: unknown[]) => searchSpecies(...args) },
}));

jest.mock('next-intl', () => ({
  useTranslations: () =>
    Object.assign((key: string, values?: { count?: number }) => (values?.count === undefined ? key : `${key} ${values.count}`), { has: () => false }),
}));

jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

import { SpeciesSearch } from '../SpeciesSearch';

/** Audit : « chien », Rechercher, puis le raccourci « Mammifères » relançait « chien ». */
describe('SpeciesSearch', () => {
  beforeEach(() => {
    searchSpecies.mockReset().mockResolvedValue({ results: [], total: 0 });
  });

  it('un raccourci de groupe cherche sans l’ancienne requête', async () => {
    render(<SpeciesSearch />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'chien' } });
    fireEvent.click(screen.getByRole('button', { name: 'landing.search.submit' }));
    await waitFor(() => expect(searchSpecies).toHaveBeenCalledWith('chien', 24, 0, {}));

    fireEvent.click(screen.getByRole('button', { name: 'Mammalia' }));
    await waitFor(() => expect(searchSpecies).toHaveBeenLastCalledWith('', 24, 0, { class: 'Mammalia' }));
    expect(screen.getByRole('searchbox')).toHaveValue('');
  });

  describe('suggestions', () => {
    const found = { results: [{ key: 1, scientificName: 'Boa constrictor' }, { key: 2, scientificName: 'Boa imperator' }], total: 2 };
    const list = () => screen.queryByRole('list', { name: 'landing.search.suggestions' });

    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    async function type(value: string) {
      const field = screen.getByRole('searchbox');
      field.focus();
      fireEvent.change(field, { target: { value } });
      await act(async () => {
        await jest.advanceTimersByTimeAsync(300);
      });
      return field;
    }

    it('annonce leur nombre', async () => {
      searchSpecies.mockResolvedValue(found);
      render(<SpeciesSearch />);
      expect(screen.getByRole('status')).toBeEmptyDOMElement();
      await type('boa');
      expect(list()).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('landing.search.suggestionCount 2');
    });

    it('Échap ferme la liste, garde la saisie et rend le focus au champ', async () => {
      searchSpecies.mockResolvedValue(found);
      render(<SpeciesSearch />);
      const field = await type('boa');
      screen.getAllByRole('link')[0].focus();
      expect(list()).toBeInTheDocument();
      const proceeded = fireEvent.keyDown(screen.getAllByRole('link')[0], { key: 'Escape' });
      expect(proceeded).toBe(false);
      expect(list()).not.toBeInTheDocument();
      expect(field).toHaveValue('boa');
      expect(field).toHaveFocus();
    });

    it('la liste se ferme quand le focus quitte la recherche', async () => {
      searchSpecies.mockResolvedValue(found);
      render(<SpeciesSearch />);
      await type('boa');
      act(() => screen.getByRole('button', { name: 'Mammalia' }).focus());
      expect(list()).not.toBeInTheDocument();
    });

    it('une réponse arrivée après la fermeture ne rouvre pas la liste', async () => {
      let answer: (value: typeof found) => void = () => {};
      searchSpecies.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      render(<SpeciesSearch />);
      await type('boa');
      act(() => screen.getByRole('button', { name: 'Mammalia' }).focus());
      await act(async () => answer(found));
      expect(list()).not.toBeInTheDocument();
    });

    it('une demande en échec n’annonce pas « aucun résultat »', async () => {
      searchSpecies.mockRejectedValue(new Error('réseau'));
      render(<SpeciesSearch />);
      await type('boa');
      expect(screen.queryByText('home.noResults')).not.toBeInTheDocument();
      expect(screen.getByRole('status')).toBeEmptyDOMElement();
    });
  });

  it('une recherche sans résultat le dit', async () => {
    render(<SpeciesSearch />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zz' } });
    fireEvent.click(screen.getByRole('button', { name: 'landing.search.submit' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('home.noResults'));
  });
});
