/** « Aujourd'hui », la page d'entrée : les soins du jour d'abord, puis tout ce qui demande un geste. */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';

jest.unmock('next-intl');
const mockRouter = { push: jest.fn(), replace: jest.fn() };
jest.mock('@/i18n/navigation', () => jest.requireActual('@/test-support/care').navigationMock(() => mockRouter, '/mes-animaux'));
let mockSearch = '';
// Même référence d'un rendu à l'autre, comme le vrai `useSearchParams` : sinon l'effet d'arrivée boucle.
const mockParams = new Map<string, URLSearchParams>();
jest.mock('next/navigation', () => ({
  useSearchParams: () => {
    if (!mockParams.has(mockSearch)) mockParams.set(mockSearch, new URLSearchParams(mockSearch));
    return mockParams.get(mockSearch);
  },
}));
jest.mock('@/components/CommonsPhoto', () => ({ CommonsPhoto: () => null }));
jest.mock('@/components/care/ReachabilityNotice', () => ({ ReachabilityNotice: () => null }));
const logout = jest.fn();
let mockSession: { user: Record<string, unknown> | null; token: string | null; isLoading: boolean; logout: jest.Mock };
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => mockSession }));

import type { AgendaItem, OverviewAnimal } from '@/lib/agenda';
import { resetReminderSettingsCache } from '@/lib/reminder-settings';
import { PARIS, TODAY, agendaOf, careItem, fakeApi, jsonResponse, renderFrench } from '@/test-support/care';
import TodayPage from '../[locale]/(app)/mes-animaux/page';

const KAA = { id: 'a1', name: 'Kaa', speciesId: 7, photos: [] };
const MOKA = { id: 'a2', name: 'Moka', speciesId: 7, photos: [] };
const repere = (over: Partial<OverviewAnimal> = {}): OverviewAnimal => ({
  id: 'a1', name: 'Kaa', measurements: [{ id: 'm', weightKg: 2, measuredAt: '2026-12-20T09:00:00.000Z' }],
  medications: [], vaccinations: [], nextAppointment: null, ...over,
});
/** Le nom de l'animal figure aussi au-dessus des soins du jour : la liste se lit dans son panneau. */
const animalsPanel = () => screen.findByRole('region', { name: 'Vos animaux' });
const occurrence = ({ body }: { body: unknown }) => {
  const { type, sourceId, scheduledAt, status } = body as Record<string, string>;
  return { occurrence: { id: `${type}:${sourceId}:${scheduledAt}`, status, eventId: 'ev', snoozedUntil: null, pointsAwarded: 0 } };
};

let api: ReturnType<typeof fakeApi>;
const start = ({ animals = [KAA] as unknown, items = [] as AgendaItem[], missed = [] as AgendaItem[], overview = [repere()], over = {} as Record<string, unknown> } = {}) => {
  api = fakeApi({
    'GET /users/me/animals': animals,
    'GET /users/me/agenda': agendaOf(items, { missed }),
    'GET /users/me/agenda/overview': { today: TODAY, timeZone: PARIS, animals: overview },
    'GET /users/me/notification-preferences': { snooze: 10, timeZone: PARIS },
    'GET /species/7': { id: 7, scientificName: 'Boa constrictor Linnaeus, 1758', class: 'Reptilia' },
    'PUT /users/me/agenda/occurrences': occurrence,
    ...over,
  });
  return renderFrench(<TodayPage />);
};
const day = () => screen.findByRole('region', { name: 'Les soins du jour' });

beforeEach(() => {
  resetReminderSettingsCache();
  mockSearch = '';
  logout.mockReset();
  mockRouter.replace.mockReset();
  mockSession = { user: { id: 'u1', email: 'a@b.c', isPremium: false }, token: 'jwt', isLoading: false, logout };
});

describe('les soins du jour', () => {
  it('se cochent d’un geste, et une journée terminée se voit', async () => {
    start({ items: [careItem(), careItem({ sourceId: 'r2', title: 'Brossage' }), careItem({ day: '2026-12-23', date: '2026-12-23T18:00:00.000Z', title: 'Bain' })] });
    const card = await day();
    await within(card).findByText('2 à faire');
    fireEvent.click(within(card).getByRole('checkbox', { name: /Nourrissage/ }));
    expect(within(card).getByText('1 à faire')).toBeInTheDocument();
    expect(within(card).getByLabelText('1 sur 2 notés')).toBeInTheDocument();
    fireEvent.click(within(card).getByRole('checkbox', { name: /Brossage/ }));
    expect(within(card).getByText('Tout est fait pour aujourd’hui.')).toBeInTheDocument();
    expect(within(card).getByText('Prochain soin demain à 19:00 : Bain.')).toBeInTheDocument();
    await waitFor(() => expect(api.writes().map(({ body }) => (body as { status: string }).status)).toEqual(['done', 'done']));

    fireEvent.click(await screen.findByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(within(card).getByText('1 à faire')).toBeInTheDocument());
  });

  it('viennent en premier, avant les oubliés, et l’agenda se lit en un appel', async () => {
    start({ animals: [KAA, MOKA], items: [careItem({ animalId: 'a2', animalName: 'Moka' })], missed: [careItem({ day: '2026-12-21' })] });
    const card = await day();
    // Plusieurs animaux : chaque ligne dit lequel.
    expect(await within(card).findByRole('checkbox', { name: /Nourrissage.*Moka/ })).toBeInTheDocument();
    const missed = screen.getByRole('region', { name: 'Oubliés ?' });
    expect(card.compareDocumentPosition(missed) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const calls = api.calls.filter(({ path }) => path === '/users/me/agenda');
    expect(calls).toHaveLength(1);
    expect(calls[0].url.searchParams.get('from')).toBeNull();
    expect(calls[0].url.searchParams.get('view')).toBe('full');
  });

  it('sans rien aujourd’hui : dit quand revenir ; sans rien du tout : propose un premier soin', async () => {
    const { unmount } = start({ items: [careItem({ day: '2026-12-24' })] });
    expect(await screen.findByText('Rien à faire aujourd’hui.')).toBeInTheDocument();
    unmount();
    start();
    expect(await screen.findByText('Aucun soin prévu.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Prévoir un soin' }));
    expect(await screen.findByRole('dialog', { name: 'Ajouter un soin' })).toBeInTheDocument();
  });

  it('en grand, le soin en retard ; coché, il laisse sa place au suivant, qui reçoit le focus', async () => {
    start({
      animals: [KAA, MOKA],
      items: [
        careItem({ id: 'r1:2026-12-22T09:00', routineId: 'r1', title: 'Brossage', animalId: 'a1', animalName: 'Kaa' }),
        careItem({ id: 'r2:2026-12-22T07:00', routineId: 'r2', title: 'Comprimé', animalId: 'a2', animalName: 'Moka', late: true }),
      ],
    });
    const card = await day();
    const late = await within(card).findByRole('checkbox', { name: /^C’est fait Comprimé.*Moka$/ });
    expect(within(card).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Moka', 'Kaa']);
    late.focus();
    fireEvent.click(late);
    await waitFor(() => expect(within(card).getByRole('checkbox', { name: /^C’est fait Brossage.*Kaa$/ })).toHaveFocus());
  });

  it('échec de l’agenda : la journée propose de réessayer, le reste s’affiche', async () => {
    start({ over: { 'GET /users/me/agenda': jsonResponse({}, 500) } });
    expect(await screen.findByText('Les soins du jour n’ont pas pu être chargés.')).toBeInTheDocument();
    expect(await within(await animalsPanel()).findByRole('link', { name: 'Kaa' })).toBeInTheDocument();
    api.routes['GET /users/me/agenda'] = agendaOf([careItem()]);
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('checkbox', { name: /Nourrissage/ })).toBeInTheDocument();
  });
});

describe('à surveiller', () => {
  const rabies = { id: 'v1', name: 'Rage', date: '2025-01-01T00:00:00.000Z', nextDueDate: '2026-12-07T00:00:00.000Z' };

  it('un rappel de vaccin dépassé se note ou se prend, avec le geste à côté', async () => {
    start({ overview: [repere({ vaccinations: [rabies] })] });
    const card = await screen.findByRole('region', { name: 'À surveiller' });
    expect(within(card).getByText('Date passée.')).toBeInTheDocument();
    fireEvent.click(within(card).getByRole('button', { name: 'Noter le rendez-vous' }));
    const dialog = await screen.findByRole('dialog', { name: 'Ajouter un soin' });
    expect(within(dialog).getByLabelText('Motif')).toHaveValue('Rappel de vaccin : Rage');
    expect(within(dialog).getByRole('radio', { name: 'Rendez-vous vétérinaire' })).toBeChecked();
  });

  it('une pesée se note sans ouvrir la fiche, pour l’un ou l’autre animal', async () => {
    start({
      animals: [KAA, MOKA],
      overview: [repere({ measurements: [] }), repere({ id: 'a2', name: 'Moka', measurements: [] })],
      over: { 'POST /users/me/animals/a2/measurements': { id: 'w' } },
    });
    expect(await screen.findByText('Kaa et Moka : des pesées à noter')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Noter une pesée' }));
    const dialog = await screen.findByRole('dialog', { name: 'Noter une pesée' });
    fireEvent.change(within(dialog).getByLabelText('Animal'), { target: { value: 'a2' } });
    fireEvent.change(within(dialog).getByLabelText(/^Poids/), { target: { value: '4,2' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(api.writes()).toEqual([{ method: 'POST', path: '/users/me/animals/a2/measurements', body: { weightKg: 4.2, measuredAt: TODAY } }]));
    expect(await screen.findByText(/Pesée de Moka notée/)).toBeInTheDocument();
  });

  it('rien à signaler : pas de rubrique vide', async () => {
    start();
    await screen.findByText('Aucun soin prévu.');
    expect(screen.queryByRole('region', { name: 'À surveiller' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Oubliés ?' })).not.toBeInTheDocument();
  });
});

describe('les animaux', () => {
  it('compte gratuit, limite atteinte : pas de bouton d’ajout, l’emplacement mène à Premium', async () => {
    start();
    const name = await within(await animalsPanel()).findByRole('link', { name: 'Kaa' });
    expect(name).toHaveAttribute('href', '/mes-animaux/a1');
    expect(await screen.findByText('Boa constrictor')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ajouter un animal' })).not.toBeInTheDocument();
    expect(document.querySelector('a[href="/parametres/abonnement"]')).toBeInTheDocument();
  });

  it('sans animal : le parcours du premier en trois étapes', async () => {
    start({ animals: [], overview: [] });
    const steps = await screen.findByRole('list', { name: 'Ajouter votre animal' });
    expect(within(steps).getAllByRole('listitem')).toHaveLength(3);
    expect(within(steps).getAllByRole('listitem')[0]).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('button', { name: 'Suivant' })).toBeDisabled();
    expect(screen.queryByRole('region', { name: 'Les soins du jour' })).not.toBeInTheDocument();
  });

  it('plus que des carnets archivés : ils restent à portée, sans parcours du premier animal', async () => {
    start({ animals: [{ ...MOKA, archivedAt: '2026-02-03T09:00:00.000Z', archiveReason: 'deceased' }] });
    expect(await screen.findByRole('link', { name: /Moka/ })).toHaveAttribute('href', '/mes-animaux/a2');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Les soins du jour' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un animal' }));
    expect(await screen.findByRole('dialog', { name: 'Ajouter un animal' })).toBeInTheDocument();
  });

  it('un animal archivé ne compte pas parmi ceux du jour', async () => {
    start({ animals: [KAA, { ...MOKA, archivedAt: '2026-02-03T09:00:00.000Z', archiveReason: 'rehomed' }] });
    expect(await within(await animalsPanel()).findByRole('link', { name: 'Kaa' })).toBeInTheDocument();
    expect(screen.queryByText('Moka')).not.toBeInTheDocument();
  });

  it('relecture ratée au changement de jour : la saisie en cours reste, l’échec se dit', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.useFakeTimers({ now: new Date('2026-12-22T10:00:00Z'), doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask', 'nextTick', 'setImmediate', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    try {
      start({ animals: [] });
      fireEvent.change(await screen.findByRole('combobox'), { target: { value: 'geck' } });
      api.routes['GET /users/me/animals'] = jsonResponse({}, 503);
      jest.setSystemTime(new Date('2026-12-23T08:00:00Z'));
      act(() => void document.dispatchEvent(new Event('visibilitychange')));
      expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
      expect(screen.getByRole('combobox')).toHaveValue('geck');
    } finally {
      jest.useRealTimers();
    }
  });

  it('un 401 au chargement ne déconnecte pas (lib/api gère la session)', async () => {
    start({ animals: jsonResponse({}, 401) });
    expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });
});

describe('arrivée depuis une fiche d’espèce', () => {
  const GUEST = { id: 'g1', email: null, isGuest: true, isPremium: false };

  it.each([
    ['compte gratuit', { id: 'u1', isPremium: false }, '/parametres/abonnement'],
    ['invité', GUEST, '/sauvegarder'],
  ])('limite atteinte (%s) : dit avant tout formulaire', async (_name, user, href) => {
    mockSearch = 'addSpecies=7&speciesName=Boa+constrictor';
    mockSession = { ...mockSession, user };
    start();
    const dialog = await screen.findByRole('dialog', { name: 'Suivre un autre animal' });
    expect(within(dialog).getByRole('link')).toHaveAttribute('href', href);
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();
    expect(mockRouter.replace).toHaveBeenCalledWith('/mes-animaux', { scroll: false });
  });

  it('premier animal : le nom courant d’abord, sans champ d’adresse de photo', async () => {
    mockSearch = 'addSpecies=7&speciesName=Eublepharis+macularius&speciesLabel=Gecko+l%C3%A9opard';
    start({ animals: [], overview: [] });
    expect(await screen.findByText(/Gecko léopard/)).toBeInTheDocument();
    expect(screen.getByText('Eublepharis macularius')).toBeInTheDocument();
    expect(document.querySelector('input[type="url"]')).toBeNull();
  });

  it('limite refusée par l’API pendant la saisie : la suite est proposée, la saisie reste', async () => {
    mockSearch = 'addSpecies=7&speciesName=Boa+constrictor';
    start({ animals: [], overview: [], over: { 'POST /users/me/animals': jsonResponse({ message: 'limit', code: 'ANIMAL_LIMIT' }, 403) } });
    const name = await screen.findByRole('textbox', { name: /^Nom/ });
    fireEvent.change(name, { target: { value: 'Kaa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('link', { name: 'Voir Premium' })).toHaveAttribute('href', '/parametres/abonnement');
    expect(name).toHaveValue('Kaa');
  });
});

it('invité : rien à sauvegarder tant qu’il n’y a pas d’animal', async () => {
  mockSession = { ...mockSession, user: { id: 'g1', email: null, isGuest: true, isPremium: false } };
  const view = start({ animals: [], overview: [] });
  await screen.findByRole('heading', { level: 2, name: 'Son carnet, prêt en trois étapes' });
  expect(screen.queryByText('Sauvegardez vos données')).not.toBeInTheDocument();
  view.unmount();
  start();
  expect(await screen.findByText('Sauvegardez vos données')).toBeInTheDocument();
});

it('sans session : l’accueil invité, aucun appel à l’API', () => {
  mockSession = { user: null, token: null, isLoading: false, logout };
  start();
  expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  expect(api.calls).toEqual([]);
});
