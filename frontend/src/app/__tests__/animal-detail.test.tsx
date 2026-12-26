import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void };
const deferred = <T,>(): Deferred<T> => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

const apiMock: Record<string, jest.Mock> = {};
jest.mock('@/lib/api', () => {
  const actual = jest.requireActual('@/lib/api');
  return {
    ...actual,
    api: new Proxy(
      {},
      {
        get: (_t, prop: string) => {
          apiMock[prop] ??= jest.fn(() => Promise.resolve([]));
          return apiMock[prop];
        },
      },
    ),
  };
});

const logout = jest.fn();
// Objet stable : comme dans l'app, `user` ne change pas d'identité à chaque rendu.
const mockSession = { user: { id: 'u1', isPremium: true }, token: 'tok', isLoading: false, logout };
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => mockSession }));

const push = jest.fn();
jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  useRouter: () => ({ push, replace: jest.fn() }),
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

// Rubriques chargées à la demande : hors sujet ici ; les fenêtres, elles, sont montées.
jest.mock('next/dynamic', () => {
  const { useEffect, useState } = jest.requireActual('react');
  return {
    __esModule: true,
    default: (load: () => Promise<{ default: React.ComponentType }>) => {
      if (!/EditAnimalModal|ArchiveDialog|DeleteAnimalDialog/.test(String(load))) return () => null;
      return function Loaded(props: object) {
        const [Component, setComponent] = useState(null);
        useEffect(() => {
          void load().then((loaded) => setComponent(() => loaded.default));
        }, []);
        return Component ? <Component {...props} /> : null;
      };
    },
  };
});
jest.mock('@/app/[locale]/(app)/mes-animaux/[id]/_components/FamilySection', () => ({
  __esModule: true,
  default: () => null,
}));

import { ApiError } from '@/lib/api';
import AnimalDetailPage from '../[locale]/(app)/mes-animaux/[id]/page';

const animal = (id: string, name: string, speciesId: number) => ({ id, name, speciesId, photos: [] });
const params = (id: string) => Promise.resolve({ locale: 'fr', id });

/** Revue frontend, constats 5 et 6 : fiche animal. */
describe('fiche animal', () => {
  beforeEach(() => {
    for (const k of Object.keys(apiMock)) delete apiMock[k];
    logout.mockReset();
    push.mockReset();
  });

  it('constat 6 : un 401 sur une section ne déconnecte pas (lib/api gère la session)', async () => {
    apiMock.getAnimal = jest.fn(() => Promise.resolve(animal('a1', 'Rango', 1)));
    apiMock.getSpecies = jest.fn(() => Promise.resolve({ scientificName: 'Pogona vitticeps' }));
    apiMock.getMedications = jest.fn(() => Promise.reject(new ApiError(401, 'Unauthorized')));
    jest.spyOn(console, 'error').mockImplementation(() => {});

    render(<AnimalDetailPage params={params('a1')} />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Rango' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'carnetPrint.title' })).toHaveAttribute('href', '/mes-animaux/a1/carnet');
    expect(await screen.findByRole('link', { name: /^animals\.sheet\.speciesGuide/ })).toHaveAttribute('href', '/species/1');
    await waitFor(() => expect(apiMock.getMedications).toHaveBeenCalled());
    expect(logout).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalledWith('/login');
    (console.error as jest.Mock).mockRestore();
  });

  it('un animal supprimé est annoncé introuvable, pas en erreur de chargement', async () => {
    apiMock.getAnimal = jest.fn(() => Promise.reject(new ApiError(404, 'Not Found')));
    jest.spyOn(console, 'error').mockImplementation(() => {});

    render(<AnimalDetailPage params={params('a1')} />);

    expect(await screen.findByText('animals.notFound')).toBeInTheDocument();
    (console.error as jest.Mock).mockRestore();
  });

  it('constat 6 : un 403 sur la fiche affiche une erreur au lieu de déconnecter', async () => {
    apiMock.getAnimal = jest.fn(() => Promise.reject(new ApiError(403, 'Forbidden')));
    jest.spyOn(console, 'error').mockImplementation(() => {});

    render(<AnimalDetailPage params={params('a1')} />);

    expect(await screen.findByText('animals.errorLoadingAnimal')).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
    (console.error as jest.Mock).mockRestore();
  });

  it('constat 5 : une réponse tardive de l’animal précédent n’écrase pas la fiche courante', async () => {
    const slowA1 = deferred<unknown>();
    apiMock.getAnimal = jest.fn((id: string) =>
      id === 'a1' ? slowA1.promise : Promise.resolve(animal('a2', 'Nala', 2)),
    );
    apiMock.getSpecies = jest.fn((id: string) =>
      Promise.resolve({ scientificName: id === '1' ? 'Pogona vitticeps' : 'Python regius' }),
    );

    const { rerender } = render(<AnimalDetailPage params={params('a1')} />);
    await waitFor(() => expect(apiMock.getAnimal).toHaveBeenCalledWith('a1', 'tok'));
    rerender(<AnimalDetailPage params={params('a2')} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Nala' })).toBeInTheDocument();
    expect(await screen.findByText('Python regius')).toBeInTheDocument();

    await act(async () => {
      slowA1.resolve(animal('a1', 'Rango', 1));
    });

    expect(screen.getByRole('heading', { level: 1, name: 'Nala' })).toBeInTheDocument();
    expect(screen.queryByText('Pogona vitticeps')).not.toBeInTheDocument();
    expect(apiMock.getSpecies).not.toHaveBeenCalledWith('1', expect.anything());
  });

  it('constat 5 : changer d’animal efface l’espèce de la fiche précédente', async () => {
    apiMock.getAnimal = jest.fn((id: string) =>
      Promise.resolve(id === 'a1' ? animal('a1', 'Rango', 1) : animal('a2', 'Nala', 2)),
    );
    apiMock.getSpecies = jest.fn((id: string) =>
      id === '1' ? Promise.resolve({ scientificName: 'Pogona vitticeps' }) : Promise.reject(new Error('down')),
    );
    jest.spyOn(console, 'error').mockImplementation(() => {});

    const { rerender } = render(<AnimalDetailPage params={params('a1')} />);
    expect(await screen.findByText('Pogona vitticeps')).toBeInTheDocument();

    rerender(<AnimalDetailPage params={params('a2')} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Nala' })).toBeInTheDocument();
    await waitFor(() => expect(apiMock.getSpecies).toHaveBeenCalledWith('2', 'fr'));
    expect(screen.queryByText('Pogona vitticeps')).not.toBeInTheDocument();
    (console.error as jest.Mock).mockRestore();
  });

  const show = (over: Record<string, unknown> = {}) => {
    apiMock.getAnimal = jest.fn(() => Promise.resolve({ ...animal('a1', 'Rango', 1), ...over }));
    apiMock.getSpecies = jest.fn(() => Promise.resolve({ scientificName: 'Pogona vitticeps', class: 'reptile' }));
    render(<AnimalDetailPage params={params('a1')} />);
    return screen.findByRole('heading', { level: 1, name: 'Rango' });
  };

  it('CARNET-03 : les rubriques se demandent ensemble, sans attendre l’espèce ni une rubrique lente', async () => {
    apiMock.getAnimalRoutines = jest.fn(() => new Promise(() => {}));
    apiMock.getAnimal = jest.fn(() => Promise.resolve(animal('a1', 'Rango', 1)));
    apiMock.getSpecies = jest.fn(() => new Promise(() => {}));
    render(<AnimalDetailPage params={params('a1')} />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Rango' })).toBeInTheDocument();
    for (const name of ['getMedications', 'getVetAppointments', 'getAnimalHealthRecords', 'getMeasurements', 'getVaccinations', 'getOffspring', 'getBreedingRecords']) {
      expect(apiMock[name]).toHaveBeenCalledTimes(1);
    }
  });

  it('CARNET-05 : une panne passagère de la fiche se rejoue sur place', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    apiMock.getAnimal = jest.fn().mockRejectedValueOnce(new ApiError(500, 'down')).mockResolvedValue(animal('a1', 'Rango', 1));
    render(<AnimalDetailPage params={params('a1')} />);
    fireEvent.click(await screen.findByRole('button', { name: 'common.retry' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Rango' })).toBeInTheDocument();
    (console.error as jest.Mock).mockRestore();
  });

  it('CARNET-19 : les allergies se lisent avant le résumé et les rubriques', async () => {
    const title = await show({ allergies: 'Métronidazole' });
    const allergies = screen.getByText('Métronidazole');
    const nav = screen.getByRole('navigation', { name: 'animals.sheet.sectionsNav' });
    expect(title.compareDocumentPosition(allergies) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(allergies.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('CARNET-10 : le sommaire mène à des rubriques présentes sur la page', async () => {
    await show();
    const tabs = within(screen.getByRole('group', { name: 'healthSpace.title' }));
    const links = () => within(screen.getByRole('navigation', { name: 'animals.sheet.sectionsNav' })).getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(links()).toEqual(['#soins', '#mesures', '#reproduction', '#identite', '#famille', '#partage']);
    fireEvent.click(tabs.getByRole('button', { name: 'healthSpace.vaccines' }));
    expect(tabs.getByRole('button', { name: 'healthSpace.vaccines' })).toHaveAttribute('aria-pressed', 'true');
    expect(links()).toEqual(['#vaccins']);
    fireEvent.click(tabs.getByRole('button', { name: 'healthSpace.medical' }));
    expect(links()).toEqual(['#traitements', '#rendez-vous', '#sante']);
    fireEvent.click(tabs.getByRole('button', { name: 'healthSpace.health' }));
    expect(links()).toEqual(['#soins', '#mesures', '#reproduction', '#identite', '#famille', '#partage']);
  });

  it('sans Premium, un carnet vide accueille au lieu de charger sans fin, et le sommaire tait la reproduction', async () => {
    mockSession.user.isPremium = false;
    try {
      show();
      expect(await screen.findByText('animals.sheet.timelineEmpty')).toBeInTheDocument();
      const nav = screen.getByRole('navigation', { name: 'animals.sheet.sectionsNav' });
      expect(nav.querySelector('a[href="#reproduction"]')).toBeNull();
    } finally {
      mockSession.user.isPremium = true;
    }
  });

  it('relecture en échec après une écriture : la fiche dit qu’elle peut dater', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    show();
    await screen.findByRole('heading', { level: 1, name: 'Rango' });
    apiMock.archiveAnimal = jest.fn(() => Promise.resolve({}));
    apiMock.getAnimal = jest.fn(() => Promise.reject(new ApiError(500, 'down')));
    fireEvent.click(screen.getAllByRole('button', { name: 'animals.sheet.moreActions' })[0]);
    fireEvent.click(screen.getByRole('menuitem', { name: 'animals.archive.action' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'animals.archive.reasons.other' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'animals.archive.confirm' })));
    expect(await screen.findByText('animals.sectionErrors.refreshFailed')).toBeInTheDocument();
    (console.error as jest.Mock).mockRestore();
  });

  describe('animal archivé', () => {
    it('le motif se corrige sans réactiver', async () => {
      show({ archivedAt: '2026-05-01T10:00:00.000Z', archiveReason: 'rehomed' });
      apiMock.archiveAnimal = jest.fn(() => Promise.resolve({}));
      await screen.findByText('animals.archive.banner.rehomed.title');
      fireEvent.click(screen.getAllByRole('button', { name: 'animals.sheet.moreActions' })[0]);
      fireEvent.click(screen.getByRole('menuitem', { name: 'animals.archive.changeReason' }));
      expect(await screen.findByRole('radio', { name: 'animals.archive.reasons.rehomed' })).toBeChecked();
      fireEvent.click(screen.getByRole('radio', { name: 'animals.archive.reasons.deceased' }));
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'common.save' })));
      expect(apiMock.archiveAnimal).toHaveBeenCalledWith('a1', 'deceased', 'tok');
    });

    const archived = { archivedAt: '2026-02-03T09:00:00.000Z', archiveReason: 'deceased', birthDate: '2015-01-01T00:00:00.000Z' };

    it('carnet lisible, sans ajout ni conseil ; la formulation est celle d’un décès', async () => {
      apiMock.getVaccinations = jest.fn(() => Promise.resolve([{ id: 'v1', name: 'Rage', date: '2024-01-01T00:00:00.000Z', nextDueDate: '2025-01-01T00:00:00.000Z' }]));
      await show(archived);
      expect(screen.getByRole('heading', { name: 'animals.archive.banner.deceased.title' })).toBeInTheDocument();
      const tabs = within(screen.getByRole('group', { name: 'healthSpace.title' }));
      expect(screen.queryByRole('button', { name: 'animals.sheet.addLabel' })).not.toBeInTheDocument();
      fireEvent.click(tabs.getByRole('button', { name: 'healthSpace.vaccines' }));
      expect(await screen.findByRole('link', { name: /animals\.vaccinations\.title/ })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'vaccinationVisit.generate' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'animals.sheet.addLabel' })).not.toBeInTheDocument();
      fireEvent.click(tabs.getByRole('button', { name: 'healthSpace.medical' }));
      expect(screen.queryByRole('button', { name: 'animals.sheet.addLabel' })).not.toBeInTheDocument();
      expect(screen.queryByText('species.careAdvice')).not.toBeInTheDocument();
      // Un rappel dépassé ne réclame plus rien pour un animal qui n'est plus là.
      expect(screen.queryByRole('list', { name: 'today.alertsTitle' })).not.toBeInTheDocument();
    });

    it('après un décès, « réactiver » n’est pas proposé : le geste reste dans le menu', async () => {
      await show(archived);
      expect(screen.queryByRole('button', { name: 'animals.archive.reactivate' })).not.toBeInTheDocument();
      fireEvent.click(screen.getAllByRole('button', { name: 'animals.sheet.moreActions' })[0]);
      await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'animals.archive.reactivate' })));
      expect(apiMock.unarchiveAnimal).toHaveBeenCalledWith('a1', 'tok');
    });

    it('réactivation refusée faute de place : la limite est expliquée, la fiche reste archivée', async () => {
      await show({ ...archived, archiveReason: 'other' });
      apiMock.unarchiveAnimal = jest.fn(() => Promise.reject(new ApiError(403, 'limit', 'ANIMAL_LIMIT')));
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'animals.archive.reactivate' })));
      expect(screen.getByRole('alert')).toHaveTextContent('animals.archive.limit');
      // La limite se dit sans rien vendre.
      expect(screen.queryByRole('link', { name: /premium/i })).not.toBeInTheDocument();
      expect(apiMock.getAnimal).toHaveBeenCalledTimes(1);
    });

    it('réactivation acceptée : la fiche est relue', async () => {
      await show({ ...archived, archiveReason: 'rehomed' });
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'animals.archive.reactivate' })));
      expect(apiMock.unarchiveAnimal).toHaveBeenCalledWith('a1', 'tok');
      expect(apiMock.getAnimal).toHaveBeenCalledTimes(2);
    });
  });

  describe('actions sur l’animal', () => {
    const open = async (action: string) => {
      fireEvent.click(screen.getAllByRole('button', { name: 'animals.sheet.moreActions' })[0]);
      await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: action })));
    };

    it('archiver demande la raison avant d’appeler l’API', async () => {
      await show();
      await open('animals.archive.action');
      const dialog = screen.getByRole('dialog');
      await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'animals.archive.confirm' })));
      expect(within(dialog).getByRole('alert')).toHaveTextContent('animals.archive.reasonRequired');
      expect(apiMock.archiveAnimal).toBeUndefined();

      fireEvent.click(within(dialog).getByRole('radio', { name: 'animals.archive.reasons.rehomed' }));
      await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'animals.archive.confirm' })));
      expect(apiMock.archiveAnimal).toHaveBeenCalledWith('a1', 'rehomed', 'tok');
    });

    it('CARNET-21 : la suppression chiffre ce qui disparaît ; un échec garde la fiche ouverte', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      apiMock.getMeasurements = jest.fn(() => Promise.resolve([{ id: 'p1', weightKg: 0.06, measuredAt: '2026-01-01T00:00:00.000Z' }]));
      apiMock.deleteAnimal = jest.fn().mockRejectedValueOnce(new ApiError(500, 'down')).mockResolvedValue({});
      await show();
      await open('animals.deleteAnimal');
      const dialog = screen.getByRole('alertdialog');
      expect(within(dialog).getByText('animals.remove.counts.measurements')).toBeInTheDocument();
      expect(within(dialog).queryByText('animals.remove.counts.medications')).not.toBeInTheDocument();

      const confirm = within(dialog).getByRole('button', { name: 'animals.remove.confirm' });
      await act(async () => fireEvent.click(confirm));
      expect(within(dialog).getByRole('alert')).toHaveTextContent('animals.errorDeleting');
      expect(push).not.toHaveBeenCalled();
      await act(async () => fireEvent.click(confirm));
      expect(push).toHaveBeenCalledWith('/mes-animaux/liste');
      expect(JSON.parse(window.sessionStorage.getItem('captivia.flash')!)).toMatchObject({ key: 'animals.remove.done' });
      window.sessionStorage.clear();
      (console.error as jest.Mock).mockRestore();
    });

    it('CARNET-22 : la photo se retire, après confirmation', async () => {
      await show({ photos: ['data:image/png;base64,xx'] });
      await open('animals.photo.remove');
      expect(apiMock.updateAnimal).toBeUndefined();
      await act(async () => fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'animals.photo.remove' })));
      expect(apiMock.updateAnimal).toHaveBeenCalledWith('a1', { photos: [] }, 'tok');
    });

    it('CRIT-06 : l’espèce se corrige sans supprimer l’animal', async () => {
      apiMock.searchSpecies = jest.fn(() => Promise.resolve({ results: [{ key: 77, scientificName: 'Pogona henrylawsoni', vernacularName: 'Dragon de Lawson' }] }));
      apiMock.getMedia = jest.fn(() => Promise.resolve({ results: [] }));
      await show();
      await open('animals.editAnimal');
      const dialog = screen.getByRole('dialog');
      const save = () => act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'common.save' })));
      expect(within(dialog).getByText('Pogona vitticeps')).toBeInTheDocument();

      fireEvent.click(within(dialog).getByRole('button', { name: 'animals.edit.correctSpecies' }));
      const field = within(dialog).getByRole('combobox', { name: /animals\.edit\.species/ });
      expect(field).toHaveFocus();
      // Rien de choisi : l'enregistrement s'arrête au champ, l'espèce actuelle n'est pas perdue.
      await save();
      expect(within(dialog).getByText('animals.edit.speciesMissing')).toBeInTheDocument();
      expect(apiMock.updateAnimal).toBeUndefined();

      fireEvent.change(field, { target: { value: 'lawson' } });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 350));
      });
      fireEvent.click(within(dialog).getByRole('option', { name: /Dragon de Lawson/ }));
      expect(within(dialog).getByText(/animals\.edit\.speciesNote/)).toBeInTheDocument();
      await save();
      expect(apiMock.updateAnimal).toHaveBeenCalledWith('a1', expect.objectContaining({ speciesId: 77, name: 'Rango' }), 'tok');
    });

    it('CRIT-10 : une famille refusée par l’API est expliquée dans la fenêtre', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      apiMock.updateAnimal = jest.fn(() => Promise.reject(new ApiError(400, 'no', 'PARENT_IS_DESCENDANT')));
      await show();
      await open('animals.editAnimal');
      const dialog = screen.getByRole('dialog');
      await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'common.save' })));
      expect(within(dialog).getByRole('alert')).toHaveTextContent('animals.family.errors.descendant');
      (console.error as jest.Mock).mockRestore();
    });

    it('modifier : la liste des parents en échec se dit et se relit', async () => {
      await show();
      apiMock.getAllAnimals = jest.fn(() => Promise.reject(new ApiError(500, 'down')));
      await open('animals.editAnimal');
      expect(await screen.findByText('animals.family.loadFailed')).toBeInTheDocument();
      apiMock.getAllAnimals = jest.fn(() => Promise.resolve([]));
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'common.retry' })));
      await waitFor(() => expect(screen.queryByText('animals.family.loadFailed')).not.toBeInTheDocument());
    });

    it('modifier : une naissance dans le futur est refusée au champ', async () => {
      await show();
      await open('animals.editAnimal');
      const dialog = screen.getByRole('dialog');
      fireEvent.change(within(dialog).getByLabelText(/animals\.birthDate/), { target: { value: '2150-01-01' } });
      await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'common.save' })));
      expect(within(dialog).getByText('animals.forms.dateFuture')).toBeInTheDocument();
      expect(apiMock.updateAnimal).toBeUndefined();
    });
  });
});
