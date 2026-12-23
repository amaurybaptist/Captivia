jest.unmock('next-intl');
jest.mock('@/i18n/navigation', () => jest.requireActual('@/test-support/care').navigationMock());

import { fireEvent, screen } from '@testing-library/react';
import { GuestView } from '../GuestView';
import { jsonResponse, renderFrench, settle } from '@/test-support/care';

const TOKEN = 'k'.repeat(43);
const care = (over: object = {}) => ({
  id: 'c1', type: 'routine', kind: null, animalId: 'a1', date: '2026-12-22T07:00:00.000Z', day: '2026-12-22',
  title: 'Nourrissage', detail: null, status: 'pending', late: false, mine: false, ...over,
});
const view = (over: object = {}) => ({
  label: 'Noël', phase: 'active', today: '2026-12-22', timeZone: 'Europe/Paris', startsOn: '2026-12-22', endsOn: '2026-12-28',
  canCheck: true, instructions: null, contactName: 'Camille', contactPhone: '06 12 34 56 78', vetName: 'Clinique', vetPhone: 'voir le frigo',
  animals: [{ id: 'a1', name: 'Moka', speciesId: 7, species: null, allergies: 'Poulet', hasPhoto: false }],
  cares: [care()], notes: [], ...over,
});

let answers: Record<string, () => Response | Promise<Response>>;
const calls: string[] = [];

beforeEach(() => {
  sessionStorage.clear();
  calls.length = 0;
  window.location.hash = TOKEN;
  answers = { view: () => jsonResponse(view()) };
  global.fetch = jest.fn(async (url: string) => {
    const path = String(url).split('/').pop()!;
    calls.push(String(url));
    return answers[path]();
  }) as unknown as typeof fetch;
});

const open = async () => {
  const result = renderFrench(<GuestView />);
  await settle();
  await settle();
  return result;
};
const box = () => screen.getByRole('checkbox', { name: /Nourrissage, Moka/ }) as HTMLInputElement;

it('dit qui, quels animaux, jusqu’à quand, avec les allergies et l’appel', async () => {
  await open();
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Vous gardez Moka');
  expect(screen.getByText('Pour Camille, jusqu’au lundi 28 décembre.')).toBeTruthy();
  expect(screen.getByText('Poulet')).toBeTruthy();
  expect(screen.getByRole('link', { name: /Appeler Camille/ }).getAttribute('href')).toBe('tel:0612345678');
  // Un « numéro » qui n'en est pas un ne devient pas un lien.
  expect(screen.queryByRole('link', { name: /vétérinaire/i })).toBeNull();
  expect(calls.join(' ')).not.toContain(TOKEN);
});

it('coche tout de suite, l’annonce, et revient en arrière si l’API refuse', async () => {
  answers.check = () => jsonResponse({ id: 'c1', status: 'done', late: false, mine: true });
  await open();
  fireEvent.click(box());
  expect(box().checked).toBe(true);
  await settle();
  expect(screen.getByText('Nourrissage : coché.')).toBeTruthy();

  answers.check = () => jsonResponse({ message: 'x' }, 500);
  fireEvent.click(box());
  await settle();
  expect(box().checked).toBe(true);
  expect(screen.getByRole('alert').textContent).toBe('La case n’a pas été enregistrée. Réessayez.');
});

it('un soin déjà noté par le propriétaire ne se décoche pas ; celui d’hier est signalé', async () => {
  answers.view = () => jsonResponse(view({ cares: [care({ status: 'done' }), care({ id: 'c0', day: '2026-12-21', date: '2026-12-21T07:00:00.000Z' })] }));
  await open();
  const [yesterday, today] = screen.getAllByRole('checkbox') as HTMLInputElement[];
  expect(screen.getByRole('heading', { name: 'Resté à faire hier' })).toBeTruthy();
  expect(yesterday.disabled).toBe(false);
  expect(today.disabled).toBe(true);
  expect(screen.getByText(/Déjà noté comme fait/)).toBeTruthy();
});

it('lecture seule et garde à venir : aucune case', async () => {
  answers.view = () => jsonResponse(view({ canCheck: false }));
  const first = await open();
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.getByText(/Les cocher revient à la personne/)).toBeTruthy();
  first.unmount();
  answers.view = () => jsonResponse(view({ phase: 'upcoming', startsOn: '2026-12-24', cares: [] }));
  await open();
  expect(screen.getByText(/La garde commence jeudi 24 décembre/)).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'Aujourd’hui' })).toBeNull();
});

it.each([
  [404, 'Ce lien ne répond plus'],
  [410, 'La garde est terminée'],
  [429, 'Trop de demandes à la suite'],
])('réponse %s : « %s »', async (status, title) => {
  answers.view = () => jsonResponse({}, status as number);
  await open();
  expect(screen.getByRole('heading', { level: 1, name: title as string })).toBeTruthy();
});

it('sans jeton, rien n’est demandé', async () => {
  window.location.hash = '';
  await open();
  expect(screen.getByRole('heading', { name: 'Il manque la fin du lien' })).toBeTruthy();
  expect(global.fetch).not.toHaveBeenCalled();
});

it('au retour au premier plan : relit ; en panne, garde la dernière version et le dit ; arrêtée, l’efface', async () => {
  await open();
  answers.view = () => Promise.reject(new TypeError('Failed to fetch'));
  fireEvent(document, new Event('visibilitychange'));
  await settle();
  await settle();
  expect(screen.getByText('Pas de connexion : voici la dernière version reçue.')).toBeTruthy();
  expect(sessionStorage.getItem('captivia:garde')).not.toContain(TOKEN);
  expect(localStorage.getItem('captivia:garde')).toBeNull();

  answers.view = () => jsonResponse({}, 404);
  fireEvent(document, new Event('visibilitychange'));
  await settle();
  expect(screen.getByRole('heading', { name: 'Ce lien ne répond plus' })).toBeTruthy();
  expect(sessionStorage.getItem('captivia:garde')).toBeNull();
});

it('envoie un mot avec l’animal concerné et le montre', async () => {
  const second = { id: 'a2', name: 'Rango', speciesId: 8, species: null, allergies: null, hasPhoto: false };
  answers.view = () => jsonResponse(view({ animals: [...view().animals, second] }));
  answers.notes = () => jsonResponse({ id: 'n1', note: 'Tout va bien', animalId: 'a1', createdAt: '2026-12-22T10:00:00.000Z' });
  await open();
  fireEvent.change(screen.getByLabelText('Votre mot'), { target: { value: 'Tout va bien' } });
  fireEvent.change(screen.getByLabelText('À propos de'), { target: { value: 'a1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Envoyer le mot' }));
  await settle();
  expect(screen.getByText('Mot envoyé.')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Mots envoyés' })).toBeTruthy();
  const body = JSON.parse((global.fetch as jest.Mock).mock.calls.at(-1)[1].body);
  expect(body).toEqual({ token: TOKEN, note: 'Tout va bien', animalId: 'a1' });
});
