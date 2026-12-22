import { act, fireEvent, render, screen } from '@testing-library/react';

jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
jest.mock('@/lib/api', () => {
  const actual = jest.requireActual('@/lib/api');
  return { ...actual, api: { ...actual.api, searchSpecies: jest.fn(), getMedia: jest.fn(), createAnimal: jest.fn() } };
});
jest.mock('@/components/usePhotoPicker', () => ({ usePhotoPicker: () => ({ inputRef: { current: null }, open: jest.fn(), onChange: jest.fn() }) }));

import { api } from '@/lib/api';
import AddAnimalFlow from '../[locale]/(app)/mes-animaux/_components/AddAnimalFlow';
const mockApi = api as typeof api & { searchSpecies: jest.Mock; getMedia: jest.Mock; createAnimal: jest.Mock };

describe('choix d’espèce dans l’ajout d’un animal', () => {
  beforeEach(() => {
    jest.useRealTimers();
    mockApi.searchSpecies.mockReset();
    mockApi.getMedia.mockReset();
  });

  it('montre la photo exacte et son crédit, puis permet de sélectionner l’espèce', async () => {
    mockApi.searchSpecies.mockResolvedValue({ results: [{
      key: 5221172,
      scientificName: 'Eublepharis macularius',
      canonicalName: 'Gecko Léopard',
      vernacularName: 'Gecko Léopard',
    }] });
    const onCreated = jest.fn();
    const onClose = jest.fn();
    render(<AddAnimalFlow token="token" isGuest={false} onCreated={onCreated} onClose={onClose} />);

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'gecko' } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350));
    });

    const photo = await screen.findByRole('img');
    expect(photo.getAttribute('src')).toContain('/images/animals/leopard-gecko');
    expect(screen.getByRole('link', { name: 'George Chernilevsky' })).toHaveAttribute('href', expect.stringContaining('commons.wikimedia.org/wiki/File:'));
    expect(screen.getByRole('link', { name: 'Domaine public' }).getAttribute('rel')).toContain('license');
    fireEvent.click(screen.getByRole('button', { name: /Gecko Léopard/ }));
    expect(await screen.findByText('onboarding.speciesChosen')).toBeInTheDocument();
    expect(mockApi.getMedia).not.toHaveBeenCalled();
  });

  it('CARNET-16 : nom manquant et naissance dans le futur, dits à leur champ, sans appel à l’API', async () => {
    mockApi.getMedia.mockResolvedValue({ results: [] });
    mockApi.searchSpecies.mockResolvedValue({ results: [{ key: 1, scientificName: 'Canis lupus familiaris', vernacularName: 'Chien' }] });
    render(<AddAnimalFlow token="token" isGuest={false} onCreated={jest.fn()} onClose={jest.fn()} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'chien' } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350));
    });
    fireEvent.click(await screen.findByRole('button', { name: /Chien/ }));
    fireEvent.click(screen.getByRole('button', { name: 'common.next' }));

    const birth = await screen.findByLabelText('animals.birthDate');
    fireEvent.change(birth, { target: { value: '2150-01-01' } });
    await act(async () => fireEvent.submit(birth.closest('form')!));
    expect(birth).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/animals\.animalName/)).toHaveAttribute('aria-invalid', 'true');
    expect(mockApi.createAnimal).not.toHaveBeenCalled();
  });

  it('recherche sans résultat ou en panne : c’est dit, au lieu d’un champ muet', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockApi.searchSpecies.mockResolvedValueOnce({ results: [] }).mockRejectedValueOnce(new Error('down'));
    render(<AddAnimalFlow token="token" isGuest={false} onCreated={jest.fn()} onClose={jest.fn()} />);
    const search = async (value: string) => {
      fireEvent.change(screen.getByRole('combobox'), { target: { value } });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 350));
      });
    };
    await search('zzz');
    expect(screen.getByText('animals.speciesNoMatch')).toBeInTheDocument();
    await search('zzzz');
    expect(screen.getByText('animals.speciesLookupUnavailable')).toBeInTheDocument();
    (console.error as jest.Mock).mockRestore();
  });
});
