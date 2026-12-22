/** L'agenda : une adresse, deux vues, et le soin d'une notification retrouvé et noté. */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';

jest.unmock('next-intl');
jest.mock('@/i18n/navigation', () => jest.requireActual('@/test-support/care').navigationMock());
jest.mock('next/navigation', () => ({ useSearchParams: jest.requireActual('@/test-support/care').searchParamsMock() }));
const session = { user: { id: 'u1', email: 'a@b.c', isGuest: false } as object | null, token: 'jwt' as string | null, isLoading: false };
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => session }));
jest.mock('@/components/care/ReachabilityNotice', () => ({ ReachabilityNotice: () => null }));

import type { AgendaItem } from '@/lib/agenda';
import { resetReminderSettingsCache } from '@/lib/reminder-settings';
import { TODAY, agendaOf, careItem, fakeApi, renderFrench, settle } from '@/test-support/care';
import AgendaPage from '../[locale]/(app)/agenda/page';

const ANIMALS = [{ id: 'a1', name: 'Kaa' }, { id: 'a2', name: 'Moka' }];
const occurrence = ({ body }: { body: unknown }) => {
  const { type, sourceId, scheduledAt, status, snoozeMinutes } = body as Record<string, string>;
  return { occurrence: { id: `${type}:${sourceId}:${scheduledAt}`, status, eventId: 'ev', snoozedUntil: snoozeMinutes ? `${TODAY}T07:20:00.000Z` : null, pointsAwarded: 0 } };
};
let api: ReturnType<typeof fakeApi>;
const start = (items: AgendaItem[], { url = '/agenda', animals = ANIMALS as object[], over = {}, agenda = agendaOf(items, over) as unknown } = {}) => {
  window.history.pushState(null, '', url);
  api = fakeApi({
    'GET /users/me/animals': animals,
    'GET /users/me/agenda': agenda,
    'GET /users/me/notification-preferences': { snooze: 20, timeZone: 'Europe/Paris' },
    'PUT /users/me/agenda/occurrences': occurrence,
  });
  return renderFrench(<AgendaPage />);
};
const agendaCalls = () => api.calls.filter(({ path }) => path === '/users/me/agenda').map(({ url }) => Object.fromEntries(url.searchParams));
const cell = (name: RegExp) => screen.getByRole('button', { name });
const grid = () => screen.findByRole('grid', { name: 'Décembre 2026'.toLowerCase() });

beforeEach(() => {
  resetReminderSettingsCache();
  Element.prototype.scrollIntoView = jest.fn();
  Element.prototype.scrollTo = jest.fn();
  session.user = { id: 'u1', email: 'a@b.c', isGuest: false };
  jest.useFakeTimers({ now: new Date(`${TODAY}T06:30:00.000Z`), doNotFake: ['setTimeout', 'setInterval', 'queueMicrotask', 'nextTick', 'setImmediate', 'requestAnimationFrame'] });
});
afterEach(async () => {
  await settle();
  jest.useRealTimers();
});

describe('vue Liste', () => {
  const items = [
    careItem(),
    ...['23', '24', '25', '26'].map((n) => careItem({ day: `2026-12-${n}` })),
    careItem({ sourceId: 'v1', type: 'vet_appointment', day: '2026-12-24', date: '2026-12-24T09:00:00.000Z', title: 'Clinique', animalId: 'a2', animalName: 'Moka' }),
  ];

  it('laisse le premier jour au serveur, écrit les visites et replie les soins habituels', async () => {
    start(items);
    expect(await screen.findByRole('checkbox', { name: /Nourrissage/ })).toBeInTheDocument();
    expect(agendaCalls()[0]).toEqual({ to: '2026-12-28', view: 'full', locale: 'fr' });
    expect(screen.getByText('Clinique')).toBeInTheDocument();
    // Demain, jeudi avec sa visite, puis vendredi et samedi d'un seul tenant : le repas se déplie.
    expect(screen.getAllByText(/^1 soin habituel/)).toHaveLength(3);
    expect(screen.getByRole('heading', { name: /vendredi 25 décembre au samedi 26 décembre/ })).toBeInTheDocument();
  });

  it('filtre par animal, et l’adresse s’en souvient', async () => {
    start(items);
    await screen.findByText('Clinique');
    fireEvent.change(await screen.findByLabelText('Animal'), { target: { value: 'a2' } });
    expect(window.location.search).toBe('?animal=a2');
    await waitFor(() => expect(screen.queryByRole('checkbox', { name: /Nourrissage/ })).not.toBeInTheDocument());
    expect(screen.getByText('Clinique')).toBeInTheDocument();
    expect(agendaCalls()).toHaveLength(1);
  });

  it('sans animal : une invitation, ni filtre ni bouton d’ajout', async () => {
    start([], { animals: [] });
    expect(await screen.findByRole('link', { name: 'Ajouter mon animal' })).toHaveAttribute('href', '/mes-animaux');
    expect(screen.queryByRole('button', { name: 'Ajouter un soin' })).not.toBeInTheDocument();
  });

  // Une période jamais lue ne s'affiche pas vide (« aucun soin ») : l'échec est dit. Celle qui était
  // à l'écran, elle, se retrouve.
  it('réseau coupé : ce qui est lu reste, une autre période dit qu’elle n’a pas été lue', async () => {
    start(items);
    await screen.findByText('Clinique');
    api.routes['GET /users/me/agenda'] = () => Promise.reject(new TypeError('network'));
    const view = (name: string) => fireEvent.click(within(screen.getByRole('group', { name: 'Affichage' })).getByRole('button', { name }));
    view('Mois');
    expect(await screen.findByText("Impossible de charger l'agenda.")).toBeInTheDocument();
    expect(screen.queryByRole('grid')).not.toBeInTheDocument();
    view('Liste');
    expect(await screen.findByText('Clinique')).toBeInTheDocument();
    await settle();
    expect(screen.queryByText("Impossible de charger l'agenda.")).not.toBeInTheDocument();
  });
});

it('un premier échec propose de réessayer', async () => {
  start([], { agenda: () => Promise.reject(new TypeError('network')) });
  expect(await screen.findByText("Impossible de charger l'agenda.")).toBeInTheDocument();
  api.routes['GET /users/me/agenda'] = agendaOf([careItem()]);
  fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
  expect(await screen.findByRole('checkbox', { name: /Nourrissage/ })).toBeInTheDocument();
});

describe('vue Mois', () => {
  const visit = careItem({ sourceId: 'v1', type: 'vet_appointment', day: '2026-12-29', date: '2026-12-29T09:00:00.000Z', title: 'Clinique' });

  it('se retrouve par son adresse et lit la grille entière', async () => {
    start([careItem(), visit], { url: '/agenda?vue=mois&jour=2026-12-29' });
    await grid();
    expect(agendaCalls()[0]).toEqual({ from: '2026-11-30', to: '2027-01-10', view: 'full', locale: 'fr' });
    await waitFor(() => expect(cell(/^mardi 29 décembre, 1 soin, dont 1 rendez-vous ou vaccin$/)).toHaveAttribute('tabindex', '0'));
    expect(cell(/^mardi 22 décembre, aujourd’hui, 1 soin$/)).toHaveAttribute('tabindex', '-1');
    expect(within(screen.getByRole('region', { name: 'mardi 29 décembre' })).getByText('Clinique')).toBeInTheDocument();
  });

  it('un rappel de vaccin n’est pas annoncé comme un rendez-vous déjà pris', async () => {
    start([careItem({ sourceId: 'x1', type: 'vaccination', allDay: true, day: '2026-12-27', date: '2026-12-27T00:00:00.000Z', title: 'Rage' })], { url: '/agenda?vue=mois' });
    await grid();
    await waitFor(() => expect(cell(/^dimanche 27 décembre, 1 soin, dont 1 rendez-vous ou vaccin$/)).toBeInTheDocument());
    expect(screen.queryByText('Rendez-vous vétérinaire', { selector: 'p span' })).not.toBeInTheDocument();
  });

  it('se parcourt au clavier : un seul arrêt de tabulation, le focus suit, même au mois suivant', async () => {
    start([], { url: '/agenda?vue=mois' });
    await grid();
    const press = async (key: string, init = {}) => {
      fireEvent.keyDown(document.activeElement!, { key, ...init });
      await settle();
      await waitFor(() => expect((document.activeElement as HTMLElement).dataset.day).toBe(new URLSearchParams(window.location.search).get('jour')));
      return (document.activeElement as HTMLElement).dataset.day;
    };
    cell(/^mardi 22 décembre/).focus();
    expect(await press('ArrowRight')).toBe('2026-12-23');
    expect(await press('ArrowDown')).toBe('2026-12-30');
    expect(await press('Home')).toBe('2026-12-28');
    expect(await press('End')).toBe('2027-01-03');
    expect(screen.getByRole('heading', { name: 'janvier 2027' })).toBeInTheDocument();
    expect(await press('PageUp')).toBe('2026-12-03');
    expect(await press('PageDown', { shiftKey: true })).toBe('2027-12-03');
    expect(document.querySelectorAll('[data-day][tabindex="0"]')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Aujourd’hui' }));
    await settle();
    expect(window.location.search).toBe(`?vue=mois&jour=${TODAY}`);
  });

  it('ajoute un soin au jour choisi, dans une fenêtre', async () => {
    start([], { url: '/agenda?vue=mois&jour=2026-12-29' });
    await grid();
    fireEvent.click(within(screen.getByRole('region', { name: 'mardi 29 décembre' })).getByRole('button', { name: 'Ajouter un soin' }));
    const dialog = await screen.findByRole('dialog', { name: 'Ajouter un soin' });
    expect(within(dialog).getByLabelText(/^Date/)).toHaveValue('2026-12-29');
    expect(within(dialog).getByLabelText(/^Fréquence/)).toHaveValue('once');
  });
});

describe('notification ouverte', () => {
  const at = `${TODAY}T07:00:00.000Z`;
  const link = (extra = '') => `/agenda?soinType=routine&source=r1&heure=${encodeURIComponent(at)}${extra}`;

  it('« Fait » : le soin est coché une fois, l’adresse nettoyée, le focus sur la ligne', async () => {
    start([careItem(), careItem({ sourceId: 'r2', title: 'Brossage' })], { url: link('&action=done') });
    await waitFor(() => expect(api.writes()).toEqual([{ method: 'PUT', path: '/users/me/agenda/occurrences', body: { type: 'routine', sourceId: 'r1', scheduledAt: at, status: 'done' } }]));
    expect(window.location.search).toBe('');
    expect(await screen.findByText('Nourrissage : fait.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /Nourrissage/ })).toHaveFocus());
  });

  it('« Plus tard » : reporté du délai réglé', async () => {
    start([careItem()], { url: link('&action=snooze') });
    await waitFor(() => expect(api.writes()).toHaveLength(1));
    expect(api.writes()[0].body).toMatchObject({ status: 'pending', snoozeMinutes: 20 });
  });

  it('par son événement, resté à faire hier : coché depuis les oublis', async () => {
    const missed = careItem({ day: '2026-12-21', eventId: 'ev-9' });
    start([], { url: '/agenda?soin=ev-9&action=done', over: { missed: [missed] } });
    await waitFor(() => expect(api.writes()).toHaveLength(1));
    expect(api.writes()[0].body).toMatchObject({ scheduledAt: missed.date, status: 'done' });
    expect(window.location.search).toBe('');
  });

  /** Répond selon la période demandée, comme l'API. */
  const byRange = (all: AgendaItem[]) => ({ url }: { url: URL }) => {
    const from = url.searchParams.get('from') ?? TODAY;
    const to = url.searchParams.get('to') as string;
    return agendaOf(all.filter(({ day }) => day >= from && day <= to), { from, to });
  };

  it('rappel donné à l’avance (rendez-vous, vaccin) : l’agenda va au jour du soin', async () => {
    const visit = careItem({ sourceId: 'v1', type: 'vet_appointment', day: '2027-01-14', date: '2027-01-14T09:00:00.000Z', title: 'Clinique' });
    const url = `/agenda?soin=ev-7&soinType=vet_appointment&source=v1&heure=${encodeURIComponent(visit.date)}&action=done`;
    const { unmount } = start([], { url, agenda: byRange([visit]) });
    expect(await within(await screen.findByRole('region', { name: 'jeudi 14 janvier' })).findByText('Clinique')).toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toBe('?vue=mois&jour=2027-01-14'));
    // Son rappel l'annonce : il ne le coche pas.
    expect(api.writes()).toEqual([]);
    expect(screen.queryByText(/Ce soin a changé/)).not.toBeInTheDocument();
    unmount();

    // Vaccin : l'échéance n'a qu'un jour, son rappel sonne à 08:00 heure locale.
    const vaccine = careItem({ sourceId: 'x1', type: 'vaccination', day: '2027-01-21', date: '2027-01-21T00:00:00.000Z', allDay: true, title: 'Rage' });
    const at = '2027-01-21T07:00:00.000Z';
    start([], { url: `/agenda?soin=ev-30&soinType=vaccination&source=x1&heure=${encodeURIComponent(at)}`, agenda: byRange([vaccine]) });
    expect(await within(await screen.findByRole('region', { name: 'jeudi 21 janvier' })).findByText('Rage')).toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toBe('?vue=mois&jour=2027-01-21'));
    expect(screen.queryByText(/Ce soin a changé/)).not.toBeInTheDocument();
  });

  it('vaccin dû, « Fait » : l’injection se note, le rappel ne s’éteint pas en silence', async () => {
    const vaccine = careItem({ sourceId: 'x1', type: 'vaccination', date: `${TODAY}T00:00:00.000Z`, allDay: true, title: 'Rage' });
    start([vaccine], { url: `/agenda?soin=e&soinType=vaccination&source=x1&heure=${encodeURIComponent(at)}&action=done` });
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(api.writes()).toEqual([]);
  });

  it('notification d’hier, soin déjà fait : la journée d’hier s’ouvre, rien ne part', async () => {
    const done = careItem({ day: '2026-12-21', eventId: 'ev-9', status: 'done' });
    start([], { url: `/agenda?soin=ev-9&soinType=routine&source=r1&heure=${encodeURIComponent(done.date)}&action=done`, agenda: byRange([done]) });
    expect(await screen.findByRole('region', { name: 'lundi 21 décembre' })).toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toBe('?vue=mois&jour=2026-12-21'));
    await settle();
    expect(api.writes()).toEqual([]);
  });

  it('un soin supprimé depuis : la page le dit', async () => {
    start([], { url: '/agenda?soin=inconnu' });
    expect(await screen.findByText(/Ce soin a changé ou n’existe plus/)).toBeInTheDocument();
  });
});

it('sans session : l’accueil invité, aucun appel à l’API', () => {
  session.user = null;
  start([]);
  expect(api.calls).toEqual([]);
  expect(screen.queryByRole('button', { name: 'Mois' })).not.toBeInTheDocument();
});

it('calendrier externe : régénérer le lien demande confirmation, et y renoncer rend le focus au bouton', async () => {
  start([], {});
  api.routes['GET /users/me/agenda/calendar-token'] = { active: true, createdAt: null };
  cleanup();
  renderFrench(<AgendaPage />);
  const trigger = await screen.findByRole('button', { name: 'Régénérer le lien' });
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(trigger);
  const question = screen.getByRole('group', { name: /L'ancien lien cessera de fonctionner/ });
  fireEvent.click(within(question).getByRole('button', { name: 'Annuler' }));
  expect(question).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  expect(api.writes()).toEqual([]);
});
