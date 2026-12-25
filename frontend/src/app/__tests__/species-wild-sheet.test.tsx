import { Suspense, type ReactNode } from 'react';
import { act, render, screen } from '@testing-library/react';

jest.unmock('next-intl');
jest.mock('@/i18n/navigation', () => ({ Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a> }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, token: null, isLoading: false }) }));
jest.mock('@/lib/api', () => ({
  ApiError: class ApiError extends Error {},
  api: {
    getSpecies: jest.fn(),
    getSpeciesHealth: jest.fn(),
    getSpeciesLegislation: jest.fn().mockResolvedValue(null),
    getRecommendedEquipment: jest.fn(),
    getSpeciesReproduction: jest.fn(),
  },
}));

import { NextIntlClientProvider } from 'next-intl';
import { api } from '@/lib/api';
import { WILD_SPECIES, isWildSpecies } from '@/content/wild-species';
import fr from '../../../messages/fr.json';
import SpeciesDetailPage from '../[locale]/(app)/species/[id]/page';

const source = [{ type: 'guide', title: 'Source', url: 'https://example.org/page' }];

async function show(latin: string, name: string, sociability = 'grégaire') {
  (api.getSpecies as jest.Mock).mockResolvedValue({
    key: 42,
    scientificName: latin,
    canonicalName: latin,
    class: 'Mammalia',
    profile: { speciesId: 42, commonNameFr: name, scientificName: latin, category: 'mammifère' },
    feeding: {
      dietType: 'carnivore', mealFrequency: 'daily', specificNeeds: 'Ration à compléter en calcium.',
      recommendedFoods: [{ name: 'Poissons', frequency: 'quotidienne', notes: '1 kg par jour' }], sources: source,
    },
    habitat: { habitatType: 'libre', minSpaceSize: 'Rivières et rizières d’Asie.', tempMin: 20, tempMax: 28, costEstimate: 'élevé', sources: source },
    behavior: { generalBehavior: 'Vit en famille.', sociability, difficultyLevel: 'expert', sources: source },
  });
  (api.getSpeciesHealth as jest.Mock).mockResolvedValue({ editorial: { diseases: [{ name: 'Calculs rénaux', symptoms: 'Fatigue' }], sources: source } });
  (api.getRecommendedEquipment as jest.Mock).mockResolvedValue(null);
  (api.getSpeciesReproduction as jest.Mock).mockResolvedValue({ gestationDays: 60, breedingDifficulty: 'avance', notes: 'Nichoir à prévoir.', sources: source });
  await act(async () => {
    render(
      <NextIntlClientProvider locale="fr" messages={fr} timeZone="Europe/Paris">
        <Suspense>
          <SpeciesDetailPage params={Promise.resolve({ locale: 'fr', id: '42' })} />
        </Suspense>
      </NextIntlClientProvider>,
    );
  });
  await screen.findByRole('heading', { level: 1 });
}

describe('fiche d’un animal sauvage', () => {
  it('décrit l’animal dans la nature, sans conseil d’élevage ni bouton d’ajout', async () => {
    await show('Aonyx cinereus', 'Loutre naine asiatique');
    expect(screen.getByText('Un animal sauvage')).toBeInTheDocument();
    expect(screen.getByText('Poissons')).toBeInTheDocument();
    expect(screen.getByText('Rivières et rizières d’Asie.')).toBeInTheDocument();
    expect(screen.getByText('Vit en famille.')).toBeInTheDocument();
    expect(screen.queryByTestId('add-species-animal')).not.toBeInTheDocument();
    for (const text of [/1 kg par jour/, /Ration à compléter/, /20–28/, /Calculs rénaux/, /Nichoir/, fr.species.difficultyLevel, fr.species.cost, fr.species.mealFrequency])
      expect(screen.queryByText(text)).not.toBeInTheDocument();
  });

  it('dit qu’un solitaire vit seul, sans conseiller de le garder seul', async () => {
    await show('Varanus komodoensis', 'Varan de Komodo', 'solitaire');
    expect(screen.getByText(fr.species.wild.solitary)).toBeInTheDocument();
    expect(screen.queryByText(fr.species.values.sociability.solitaire)).not.toBeInTheDocument();
  });

  it('garde la fiche complète et le bouton pour un animal de compagnie', async () => {
    await show('Mustela putorius furo', 'Furet');
    expect(screen.queryByText('Un animal sauvage')).not.toBeInTheDocument();
    expect(screen.getByTestId('add-species-animal')).toBeInTheDocument();
    expect(screen.getByText('Calculs rénaux')).toBeInTheDocument();
    expect(screen.getByText(/1 kg par jour/)).toBeInTheDocument();
  });

  it('ne range parmi les animaux sauvages ni animal domestique ni nom absent', () => {
    for (const latin of ['Felis catus', 'Mus musculus domesticus', 'Mustela putorius furo', 'Boa constrictor', '', null]) expect(isWildSpecies(latin)).toBe(false);
    expect(new Set(WILD_SPECIES).size).toBe(WILD_SPECIES.length);
  });
});
