import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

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

const fetchAgenda = jest.fn();
jest.mock('@/lib/agenda', () => ({
  ...jest.requireActual('@/lib/agenda'),
  fetchAgenda: (...args: unknown[]) => fetchAgenda(...args),
}));

const logout = jest.fn();
let mockSession: { user: Record<string, unknown> | null; token: string | null; isLoading: boolean; logout: jest.Mock } = {
  user: { id: 'u1', isPremium: false },
  token: 'tok',
  isLoading: false,
  logout,
};
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => mockSession }));

jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/mes-animaux',
  Link: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

import { ApiError } from '@/lib/api';
import { localDayKey } from '@/lib/dates';
import TodayPage from '../[locale]/(app)/mes-animaux/page';

const today = new Date();
const at = (hour: number, offset = 0) => {
  const d = new Date(today);
  d.setDate(d.getDate() + offset);
  d.setHours(hour, 0, 0, 0);
  return d;
};

/** Tableau de bord « Aujourd'hui » : page d'entrée de l'app (onglet « Mes animaux »). */
describe('tableau de bord « Aujourd’hui »', () => {
  beforeEach(() => {
    for (const k of Object.keys(apiMock)) delete apiMock[k];
    fetchAgenda.mockReset().mockResolvedValue({ from: '', to: '', truncated: false, items: [] });
    logout.mockReset();
    mockSession = { user: { id: 'u1', isPremium: false }, token: 'tok', isLoading: false, logout };
  });

  it('sans animal : le parcours du premier animal en trois étapes', async () => {
    apiMock.getAllAnimals = jest.fn(() => Promise.resolve([]));
    render(<TodayPage />);

    expect(await screen.findByRole('heading', { level: 2, name: 'onboarding.title' })).toBeInTheDocument();
    const steps = screen.getByRole('list', { name: 'onboarding.stepsLabel' });
    expect(within(steps).getAllByRole('listitem')).toHaveLength(3);
    expect(within(steps).getAllByRole('listitem')[0]).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('button', { name: 'common.next' })).toBeDisabled();
  });

  it('plus que des carnets archivés : ils restent à portée, sans parcours du premier animal', async () => {
    apiMock.getAllAnimals = jest.fn(() =>
      Promise.resolve([{ id: 'a3', name: 'Moka', speciesId: 7, photos: [], archivedAt: '2026-02-03T09:00:00.000Z', archiveReason: 'deceased' }]),
    );
    render(<TodayPage />);
    expect(await screen.findByRole('link', { name: /Moka/ })).toHaveAttribute('href', '/mes-animaux/a3');
    expect(screen.queryByText('onboarding.title')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'animals.addAnimal' })).toBeInTheDocument();
  });

  it('sept animaux : le vaccin dépassé du septième s’affiche comme les autres', async () => {
    mockSession = { ...mockSession, user: { id: 'u1', isPremium: true } };
    const seven = Array.from({ length: 7 }, (_, i) => ({ id: `a${i}`, name: `Animal ${i}`, speciesId: 7, photos: [] }));
    apiMock.getAllAnimals = jest.fn(() => Promise.resolve(seven));
    apiMock.getSpecies = jest.fn(() => Promise.resolve({ scientificName: 'Boa constrictor', class: 'Reptilia' }));
    apiMock.getVaccinations = jest.fn((id: string) =>
      Promise.resolve(id === 'a6' ? [{ id: 'v1', name: 'Rage', date: '2024-01-01T00:00:00.000Z', nextDueDate: at(12, -40).toISOString() }] : []),
    );
    render(<TodayPage />);
    expect(await screen.findByText('today.alerts.vaccineOverdue.title')).toBeInTheDocument();
    expect(apiMock.getVaccinations).toHaveBeenCalledTimes(7);
    expect(apiMock.getSpecies).toHaveBeenCalledTimes(1);
  });

  it('fiche d’espèce qui ne répond pas : les alertes de tous les animaux arrivent quand même', async () => {
    mockSession = { ...mockSession, user: { id: 'u1', isPremium: true } };
    apiMock.getAllAnimals = jest.fn(() => Promise.resolve(Array.from({ length: 7 }, (_, i) => ({ id: `a${i}`, name: `Animal ${i}`, speciesId: 7, photos: [] }))));
    apiMock.getSpeciesHealth = jest.fn(() => new Promise(() => {}));
    render(<TodayPage />);
    await waitFor(() => expect(apiMock.getVaccinations).toHaveBeenCalledTimes(7));
  });

  it('relecture ratée au changement de jour : les animaux et la saisie en cours restent, l’échec se dit', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.useFakeTimers({ now: new Date('2026-06-15T10:00:00'), doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask', 'nextTick', 'setImmediate', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    try {
      apiMock.getAllAnimals = jest.fn().mockResolvedValueOnce([]).mockRejectedValue(new ApiError(503, 'down'));
      render(<TodayPage />);
      const field = await screen.findByRole('combobox');
      fireEvent.change(field, { target: { value: 'geck' } });
      jest.setSystemTime(new Date('2026-06-16T08:00:00'));
      await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
      expect(await screen.findByText('animals.sectionErrors.refreshFailed')).toBeInTheDocument();
      expect(screen.getByRole('combobox')).toHaveValue('geck');
      expect(screen.queryByText('today.loadError')).not.toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });

  it('app laissée ouverte jusqu’au lendemain : le jour, les animaux et l’agenda sont relus au retour', async () => {
    jest.useFakeTimers({ now: new Date('2026-06-15T10:00:00'), doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask', 'nextTick', 'setImmediate', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    try {
      apiMock.getAllAnimals = jest.fn(() => Promise.resolve([{ id: 'a1', name: 'Kaa', speciesId: 7, photos: [] }]));
      render(<TodayPage />);
      await screen.findByRole('heading', { level: 1, name: 'today.title' });
      await waitFor(() => expect(fetchAgenda).toHaveBeenLastCalledWith('tok', '2026-06-15', expect.anything()));
      jest.setSystemTime(new Date('2026-06-15T18:00:00'));
      await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
      expect(fetchAgenda).toHaveBeenCalledTimes(1);
      jest.setSystemTime(new Date('2026-06-16T08:00:00'));
      await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
      await waitFor(() => expect(fetchAgenda).toHaveBeenLastCalledWith('tok', '2026-06-16', expect.anything()));
      expect(apiMock.getAllAnimals).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('un animal : agenda des 8 jours, frise, alertes, carte et emplacement verrouillé (compte gratuit)', async () => {
    apiMock.getAllAnimals = jest.fn(() => Promise.resolve([{ id: 'a1', name: 'Kaa', speciesId: 7, photos: [] }]));
    apiMock.getVaccinations = jest.fn(() =>
      Promise.resolve([{ id: 'v1', name: 'Rage', date: '2025-01-01T00:00:00.000Z', nextDueDate: at(12, -2).toISOString() }]),
    );
    apiMock.getSpecies = jest.fn(() => Promise.resolve({ scientificName: 'Boa constrictor Linnaeus, 1758', class: 'Reptilia' }));
    fetchAgenda.mockResolvedValue({
      from: '',
      to: '',
      truncated: false,
      items: [
        {
          id: 'i1', date: at(23).toISOString(), day: localDayKey(today), allDay: false, type: 'routine',
          animalId: 'a1', animalName: 'Kaa', title: 'Nourrissage', detail: null, status: 'pending', sourceId: 'r1',
        },
      ],
    });

    render(<TodayPage />);

    expect(await screen.findByRole('heading', { level: 1, name: 'today.title' })).toBeInTheDocument();
    const [, from, to] = fetchAgenda.mock.calls[0];
    expect(from).toBe(localDayKey(today));
    expect(to).toBe(localDayKey(at(12, 7)));

    const timeline = await screen.findByRole('list', { name: 'today.timelineLabel' });
    expect(within(timeline).getByText('Nourrissage')).toBeInTheDocument();
    expect(within(timeline).getByText('today.status.due')).toBeInTheDocument();

    expect(await screen.findByText('today.alerts.vaccineOverdue.title')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveAttribute('data-severity', 'urgent');

    const name = screen.getByRole('link', { name: 'Kaa' });
    expect(name).toHaveAttribute('href', '/mes-animaux/a1');
    expect(name.closest('article')).not.toBeNull();
    expect(await screen.findByText('Boa constrictor')).toBeInTheDocument();
    // Gratuit, limite atteinte : pas de bouton d'ajout, l'emplacement verrouillé mène à Premium.
    expect(screen.queryByRole('button', { name: 'animals.addAnimal' })).not.toBeInTheDocument();
    expect(screen.getByText('lockedTitle')).toBeInTheDocument(); // espace de noms « guest »
  });

  it('échec de l’agenda : la frise propose de réessayer, le reste s’affiche', async () => {
    apiMock.getAllAnimals = jest.fn(() => Promise.resolve([{ id: 'a1', name: 'Kaa', speciesId: 7, photos: [] }]));
    fetchAgenda.mockRejectedValue(new Error('network'));
    jest.spyOn(console, 'error').mockImplementation(() => {});

    render(<TodayPage />);

    expect(await screen.findByText('today.agendaError')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'common.retry' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kaa' })).toBeInTheDocument();
    (console.error as jest.Mock).mockRestore();
  });

  it('un 401 au chargement ne déconnecte pas (lib/api gère la session)', async () => {
    apiMock.getAllAnimals = jest.fn(() => Promise.reject(new ApiError(401, 'Unauthorized')));
    render(<TodayPage />);

    expect(await screen.findByText('today.loadError')).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  it('sans session : l’accueil invité, aucun appel à l’API', () => {
    mockSession = { user: null, token: null, isLoading: false, logout };
    render(<TodayPage />);

    expect(screen.getByRole('heading', { level: 1, name: 'entryTitle' })).toBeInTheDocument();
    expect(apiMock.getAllAnimals).toBeUndefined();
    expect(fetchAgenda).not.toHaveBeenCalled();
  });
});
