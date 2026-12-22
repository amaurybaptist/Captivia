import { act, fireEvent, render, screen } from '@testing-library/react';

jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key, useLocale: () => 'fr' }));
jest.mock('@/lib/api', () => {
  const actual = jest.requireActual('@/lib/api');
  return { ...actual, api: { ...actual.api, searchSpecies: jest.fn(), getMedia: jest.fn(), createAnimal: jest.fn(), getRoutineTemplates: jest.fn(), createRoutine: jest.fn() } };
});
jest.mock('@/components/usePhotoPicker', () => ({ usePhotoPicker: ({ onFile }: { onFile: (file: Blob) => void }) => ({ inputRef: { current: null }, open: () => onFile(new Blob(['x'])), onChange: jest.fn() }) }));
let mockCompressed: (url: string) => void = () => {};
jest.mock('@/lib/image', () => ({
  ...jest.requireActual('@/lib/image'),
  compressImageToDataUrl: () => new Promise<string>((resolve) => { mockCompressed = resolve; }),
}));

import { api } from '@/lib/api';
import AddAnimalFlow from '../[locale]/(app)/mes-animaux/_components/AddAnimalFlow';
const mockApi = api as typeof api & { searchSpecies: jest.Mock; getMedia: jest.Mock; createAnimal: jest.Mock; getRoutineTemplates: jest.Mock; createRoutine: jest.Mock };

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
    // Les crédits sont sous la liste, hors des choix : toucher une espèce n'ouvre plus un autre site.
    expect(photo.closest('li')!.querySelector('a')).toBeNull();
    fireEvent.click(screen.getByText('speciesSearch.photoCredits'));
    screen.getByText('speciesSearch.photoCredits').closest('details')!.open = true;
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

  it('enregistrer pendant la préparation de la photo : on l’attend, elle n’est pas perdue', async () => {
    mockApi.createAnimal.mockReset().mockResolvedValue({ id: 'n1' });
    mockApi.getRoutineTemplates.mockResolvedValue([]);
    render(<AddAnimalFlow token="token" isGuest={false} preselected={{ id: 1, name: 'Canis lupus familiaris' }} onCreated={jest.fn()} onClose={jest.fn()} />);
    const name = screen.getByLabelText(/animals\.animalName/);
    fireEvent.change(name, { target: { value: 'Pépito' } });
    fireEvent.click(screen.getByRole('button', { name: 'animals.choosePhotoFile' }));
    await act(async () => fireEvent.submit(name.closest('form')!));
    expect(mockApi.createAnimal).not.toHaveBeenCalled();
    await act(async () => mockCompressed('data:image/jpeg;base64,AAAA'));
    await act(async () => fireEvent.submit(name.closest('form')!));
    expect(mockApi.createAnimal).toHaveBeenCalledWith(expect.objectContaining({ photos: ['data:image/jpeg;base64,AAAA'] }), 'token');
  });

  it('une routine refusée sur deux : seule celle-ci est renvoyée au nouvel essai', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockApi.createAnimal.mockReset().mockResolvedValue({ id: 'n1' });
    mockApi.getRoutineTemplates.mockResolvedValue(['R1', 'R2'].map((id) => ({ id, type: 'nourrissage', frequency: 'daily', schedule: {}, name: id })));
    mockApi.createRoutine.mockImplementationOnce(() => Promise.resolve({})).mockImplementationOnce(() => Promise.reject(new Error('down'))).mockResolvedValue({});
    const onClose = jest.fn();
    render(<AddAnimalFlow token="token" isGuest={false} preselected={{ id: 1, name: 'Canis lupus familiaris' }} onCreated={jest.fn()} onClose={onClose} />);
    const name = screen.getByLabelText(/animals\.animalName/);
    fireEvent.change(name, { target: { value: 'Pépito' } });
    await act(async () => fireEvent.submit(name.closest('form')!));
    const add = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'animals.routineTemplates.addSelected' })));
    await add();
    expect(onClose).not.toHaveBeenCalled();
    await add();
    expect(mockApi.createRoutine.mock.calls.map((call) => call[1].name)).toEqual(['R1', 'R2', 'R2']);
    expect(onClose).toHaveBeenCalled();
  });

  it('au clavier, les flèches parcourent les espèces proposées et reviennent au champ', async () => {
    mockApi.getMedia.mockResolvedValue({ results: [] });
    mockApi.searchSpecies.mockResolvedValue({ results: [{ key: 1, scientificName: 'Canis lupus', vernacularName: 'Loup' }, { key: 2, scientificName: 'Canis aureus', vernacularName: 'Chacal' }] });
    render(<AddAnimalFlow token="token" isGuest={false} onCreated={jest.fn()} onClose={jest.fn()} />);
    const field = screen.getByRole('combobox');
    fireEvent.change(field, { target: { value: 'canis' } });
    const wolf = await screen.findByRole('button', { name: /Loup/ });
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    expect(wolf).toHaveFocus();
    fireEvent.keyDown(wolf, { key: 'ArrowDown' });
    expect(screen.getByRole('button', { name: /Chacal/ })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(field).toHaveFocus();

    // Échap : la liste se ferme, la fenêtre qui la contient n'entend rien.
    const outer = jest.fn();
    document.addEventListener('keydown', outer, true);
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    outer.mockClear();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    document.removeEventListener('keydown', outer, true);
    expect(outer).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /Loup/ })).not.toBeInTheDocument();
    expect(field).toHaveFocus();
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
