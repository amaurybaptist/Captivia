import type { ReactNode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

jest.mock('next-intl', () => ({ useLocale: () => 'fr', useTranslations: () => (key: string) => key }));
jest.mock('@/i18n/navigation', () => ({ Link: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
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
    expect(photo.getAttribute('src')).toContain('/images/animals/eublepharis-macularius');
    // Les crédits sont sous la liste, hors des choix : toucher une espèce n'ouvre pas un autre site.
    expect(photo.closest('li')!.querySelector('a')).toBeNull();
    fireEvent.click(screen.getByText('speciesSearch.photoCredits'));
    screen.getByText('speciesSearch.photoCredits').closest('details')!.open = true;
    expect(screen.getByRole('link', { name: 'Viktor Strenada' })).toHaveAttribute('href', expect.stringContaining('inaturalist.org/observations/'));
    expect(screen.getByRole('link', { name: 'CC BY 4.0' }).getAttribute('rel')).toContain('license');
    fireEvent.click(screen.getByRole('option', { name: /Gecko Léopard/ }));
    expect(await screen.findByText(/onboarding\.speciesChosen/)).toBeInTheDocument();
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
    fireEvent.click(await screen.findByRole('option', { name: /Chien/ }));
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

  it('Échap ferme la liste sans fermer la fenêtre qui la contient', async () => {
    mockApi.getMedia.mockResolvedValue({ results: [] });
    mockApi.searchSpecies.mockResolvedValue({ results: [{ key: 1, scientificName: 'Canis lupus', vernacularName: 'Loup', category: 'mammifère' }] });
    render(<AddAnimalFlow token="token" isGuest={false} onCreated={jest.fn()} onClose={jest.fn()} />);
    const field = screen.getByRole('combobox');
    field.focus();
    fireEvent.change(field, { target: { value: 'canis' } });
    await screen.findByRole('option', { name: /Loup/ });

    const outer = jest.fn();
    document.addEventListener('keydown', outer, true);
    fireEvent.keyDown(field, { key: 'Escape' });
    document.removeEventListener('keydown', outer, true);
    expect(outer).not.toHaveBeenCalled();
    expect(screen.queryByRole('option', { name: /Loup/ })).not.toBeInTheDocument();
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

  it('rappelle la règle du pays à qui arrive d’une fiche espèce, sans l’étape du choix', async () => {
    localStorage.setItem('captivia.legal-country', 'BE');
    const citations = [{ article: 'art. 77', quote: 'x', lang: 'fr', text: { title: 'Ordonnance', url: 'https://example.org/a', version: '2012-04-17' } }];
    const rules = jest.spyOn(api, 'getSpeciesLegislation').mockResolvedValue({ editorial: [{ country: 'BE-BRU', details: { regime: null, reasonCode: 'acquisition_banned', citations } }] } as never);
    render(<AddAnimalFlow token="token" isGuest preselected={{ id: 2498388, name: 'Aix galericulata' }} onCreated={jest.fn()} onClose={jest.fn()} />);

    expect(await screen.findByText(/reminder\.acquisition/)).toBeInTheDocument();
    expect(rules).toHaveBeenCalledWith('2498388', 'BE');
    expect(screen.getByRole('link', { name: 'reminder.link' })).toHaveAttribute('href', '/species/2498388#legislation');
    localStorage.clear();
    rules.mockRestore();
  });
});
