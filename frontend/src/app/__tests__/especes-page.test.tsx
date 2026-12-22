import type { ReactNode } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useSearchParams } from 'next/navigation';

jest.mock('next/navigation', () => ({ useSearchParams: jest.fn() }));
jest.mock('next-intl', () => ({ useLocale: () => 'fr', useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key) }));
jest.mock('@/i18n/navigation', () => ({ Link: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
jest.mock('@/lib/api', () => ({ api: { searchSpecies: jest.fn(), getMedia: jest.fn().mockResolvedValue([]) } }));

import { api } from '@/lib/api';
import SpeciesSearchPage from '../[locale]/(app)/especes/page';

const search = api.searchSpecies as jest.Mock;
const boa = { key: 1, vernacularName: 'Boa constricteur', scientificName: 'Boa constrictor', category: 'reptile', group: 'snake' };
const settle = () => act(async () => {});

describe('/especes', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/especes');
    Element.prototype.scrollIntoView = jest.fn();
    search.mockReset().mockResolvedValue({ results: [boa], total: 1 });
    (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams());
  });

  it('à l’arrivée : chien, chat et lapin accessibles par de vrais liens, sans recherche', async () => {
    render(<SpeciesSearchPage />);
    await settle();
    const common = screen.getByRole('region', { name: 'speciesSearch.commonTitle' });
    expect(within(common).getByRole('link', { name: 'Chien' })).toHaveAttribute('href', '/species/5287871');
    expect(within(common).getByRole('link', { name: 'Chat domestique' })).toHaveAttribute('href', '/species/5281802');
    expect(within(common).getByRole('link', { name: 'Axolotl' })).toHaveAttribute('href', '/species/5209105');
    expect(search).not.toHaveBeenCalled();
  });

  it('un groupe choisi en photo : résultats, focus sur leur titre, une seule rangée de filtres', async () => {
    render(<SpeciesSearchPage />);
    fireEvent.click(screen.getByRole('button', { name: 'speciesSearch.groups.arachnids' }), { detail: 0 });
    await settle();
    expect(search).toHaveBeenCalledWith('', 24, 0, { class: 'Arachnida' });
    expect(screen.getByRole('heading', { level: 2, name: 'speciesSearch.groups.arachnids' })).toHaveFocus();
    expect(screen.getAllByRole('button', { name: 'speciesSearch.groups.arachnids' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'speciesSearch.groups.arachnids' })).toHaveAttribute('aria-pressed', 'true');
    expect(window.location.search).toBe('?groupe=arachnids');

    fireEvent.click(screen.getByRole('button', { name: 'speciesSearch.groups.all' }));
    expect(screen.getByRole('region', { name: 'speciesSearch.commonTitle' })).toBeInTheDocument();
  });

  it('aucun résultat : noms proches présentés comme tels ; GBIF seulement à la demande, à part', async () => {
    (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams('q=boaa'));
    search.mockResolvedValue({ results: [], total: 0, suggestions: [boa] });
    render(<SpeciesSearchPage />);
    await settle();
    expect(screen.getByText('speciesSearch.emptyTitle')).toBeInTheDocument();
    const close = screen.getByRole('region', { name: 'speciesSearch.suggestionsTitle' });
    expect(within(close).getByRole('link', { name: 'Boa constricteur' })).toBeInTheDocument();
    expect(search).toHaveBeenCalledTimes(1);

    search.mockResolvedValue({ results: [], total: 0, degraded: true });
    const gbif = screen.getByRole('region', { name: 'speciesSearch.gbif.title' });
    await act(async () => fireEvent.click(within(gbif).getByRole('button', { name: 'speciesSearch.gbif.action' })));
    expect(search).toHaveBeenLastCalledWith('boaa', 24, 0, { source: 'gbif' });
    // Panne de GBIF : une liste vide ne prouve pas que l'espèce n'existe pas.
    expect(within(gbif).getByText('speciesSearch.gbif.failed')).toBeInTheDocument();
  });
});
