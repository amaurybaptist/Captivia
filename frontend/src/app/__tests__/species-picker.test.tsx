import { useState, type ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

let mockLocale = 'fr';
jest.mock('next-intl', () => ({ useLocale: () => mockLocale, useTranslations: () => (key: string) => key }));
jest.mock('@/i18n/navigation', () => ({ Link: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
jest.mock('@/lib/api', () => ({ api: { searchSpecies: jest.fn(), getSpeciesLegislation: jest.fn(), getMedia: jest.fn().mockResolvedValue([]) } }));

import { api } from '@/lib/api';
import SpeciesPicker, { type PickedSpecies } from '../[locale]/(app)/mes-animaux/_components/SpeciesPicker';

const search = api.searchSpecies as jest.Mock;
const legislation = api.getSpeciesLegislation as jest.Mock;
const boa = { key: 1, vernacularName: 'Boa constricteur', scientificName: 'Boa constrictor', category: 'reptile', group: 'snake', names: { de: 'Abgottschlange' } };
const imperial = { key: 2, vernacularName: 'Boa impérial', scientificName: 'Boa imperator', category: 'reptile', group: 'snake', names: {} };

let picked: PickedSpecies | null = null;
function Harness() {
  const [value, setValue] = useState<PickedSpecies | null>(null);
  return <SpeciesPicker id="species" label="Espèce" value={value} onChange={(next) => { picked = next; setValue(next); }} />;
}
const field = () => screen.getByRole('combobox');
async function type(value: string) {
  fireEvent.change(field(), { target: { value } });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(350);
  });
}

describe('choix d’une espèce', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockLocale = 'fr';
    picked = null;
    localStorage.clear();
    legislation.mockReset().mockResolvedValue({ editorial: [] });
    search.mockReset().mockResolvedValue({ results: [boa, imperial], total: 2 });
  });
  afterEach(() => jest.useRealTimers());

  it('au clavier : flèches pour parcourir, Entrée pour choisir', async () => {
    render(<Harness />);
    await type('boa');
    expect(field()).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(field(), { key: 'ArrowDown' });
    fireEvent.keyDown(field(), { key: 'ArrowDown' });
    const second = screen.getByRole('option', { name: /Boa impérial/ });
    expect(field()).toHaveAttribute('aria-activedescendant', second.id);
    expect(second).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(picked).toMatchObject({ id: 2, name: 'Boa imperator', label: 'Boa impérial' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('Échap ferme la liste sans perdre la saisie, une flèche la rouvre', async () => {
    render(<Harness />);
    await type('boa');
    field().focus();
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(field()).toHaveValue('boa');
    fireEvent.keyDown(field(), { key: 'ArrowDown' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('aucun résultat : le dit et propose GBIF, sans l’interroger d’office', async () => {
    search.mockResolvedValue({ results: [], total: 0 });
    render(<Harness />);
    await type('varan de komodo');
    expect(screen.getByText('animals.speciesNoMatch')).toBeInTheDocument();
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenLastCalledWith('varan de komodo', 10, 0, {});

    search.mockResolvedValue({ results: [{ key: 9, scientificName: 'Varanus komodoensis Ouwens, 1912', canonicalName: 'Varanus komodoensis', class: 'Squamata' }], total: 1, source: 'gbif' });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'speciesSearch.gbif.action' })));
    expect(search).toHaveBeenLastCalledWith('varan de komodo', 10, 0, { source: 'gbif' });
    fireEvent.click(screen.getByRole('option', { name: 'Varanus komodoensis' }));
    expect(picked).toEqual({ id: 9, name: 'Varanus komodoensis', label: undefined, euInvasive: false });
  });

  it('panne : erreur annoncée et nouvelle tentative', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    search.mockRejectedValueOnce(new Error('down'));
    render(<Harness />);
    await type('boa');
    expect(screen.getByRole('alert')).toHaveTextContent('animals.speciesLookupUnavailable');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'common.retry' })));
    expect(screen.getByRole('option', { name: /Boa constricteur/ })).toBeInTheDocument();
    (console.error as jest.Mock).mockRestore();
  });

  it('une réponse en retard ne remplace pas la recherche suivante', async () => {
    let late!: (value: unknown) => void;
    search.mockImplementationOnce(() => new Promise((resolve) => { late = resolve; }));
    render(<Harness />);
    await type('bo');
    await type('boa i');
    await act(async () => late({ results: [{ ...boa, key: 3, vernacularName: 'Bouvreuil' }], total: 1 }));
    expect(screen.queryByRole('option', { name: /Bouvreuil/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });

  it('avant toute saisie : un appui choisit un animal courant, sans recherche', async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Chien' }));
    expect(picked).toMatchObject({ id: 5287871, name: 'Canis familiaris', label: 'Chien' });
    expect(field()).toHaveValue('Chien');
    await waitFor(() => expect(search).not.toHaveBeenCalled());
  });

  it('dans une autre langue : le nom traduit, sinon le nom français annoncé comme tel', async () => {
    mockLocale = 'de';
    render(<Harness />);
    await type('boa');
    expect(screen.getByText('Abgottschlange')).not.toHaveAttribute('lang');
    expect(screen.getByText('Boa impérial')).toHaveAttribute('lang', 'fr');
  });

  it('espèce exotique envahissante : information au moment du choix, sans blocage', async () => {
    search.mockResolvedValue({ results: [{ ...boa, euInvasive: true }], total: 1 });
    render(<Harness />);
    await type('boa');
    fireEvent.click(screen.getByRole('option', { name: /Boa constricteur/ }));
    expect(picked).toMatchObject({ id: 1, euInvasive: true });
    expect(screen.getByText('animals.speciesInvasive')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'animals.speciesInvasiveLink' })).toHaveAttribute('href', '/species/1#legislation');
  });

  describe('réglementation du pays de la personne', () => {
    const cited = (details: object) => ({
      country: 'DE',
      needsReview: true,
      status: null,
      details: { citations: [{ article: '1', quote: 'x', lang: 'de', text: { title: 'BArtSchV', url: 'https://example.org/a', version: '2026-01-01' } }], ...details },
    });
    const pick = async (details: object) => {
      localStorage.setItem('captivia.legal-country', 'DE');
      legislation.mockResolvedValue({ editorial: [cited(details)] });
      render(<Harness />);
      await type('boa');
      await act(async () => fireEvent.click(screen.getByRole('option', { name: /Boa constricteur/ })));
    };

    it.each(['prohibited', 'authorisation', 'declaration'])('%s : le rappelle avec un lien, sans empêcher le choix', async (regime) => {
      await pick({ regime });
      expect(legislation).toHaveBeenCalledWith('1', 'DE');
      expect(screen.getByText(new RegExp(`reminder.${regime}`))).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'reminder.link' })).toHaveAttribute('href', '/species/1#legislation');
      expect(picked).toMatchObject({ id: 1 });
    });

    it.each([{ regime: 'free' }, { regime: null }, { regime: 'authorisation', variants: [{ code: 'domestic_form', regime: 'domestic' }] }])('ne dit rien pour %j', async (details) => {
      await pick(details);
      expect(screen.queryByText(/reminder\./)).not.toBeInTheDocument();
    });

    it('une panne reste silencieuse', async () => {
      legislation.mockRejectedValue(new Error('réseau'));
      render(<Harness />);
      await type('boa');
      await act(async () => fireEvent.click(screen.getByRole('option', { name: /Boa constricteur/ })));
      expect(screen.queryByText(/reminder\./)).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(picked).toMatchObject({ id: 1 });
    });
  });
});
