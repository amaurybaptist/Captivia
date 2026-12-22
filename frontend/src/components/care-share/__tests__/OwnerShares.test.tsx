jest.unmock('next-intl');
jest.mock('@/i18n/navigation', () => jest.requireActual('@/test-support/care').navigationMock());
const mockUser = { current: { id: 'u1', isGuest: false } as object };
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser.current, token: 't', isLoading: false }) }));

import { fireEvent, screen, within } from '@testing-library/react';
import { OwnerShares } from '../OwnerShares';
import { SitterBanner } from '../SitterBanner';
import { jsonResponse, renderFrench, settle } from '@/test-support/care';
import { CareRow } from '@/components/care/CareRow';
import { careItem } from '@/test-support/care';

const share = (over: object = {}) => ({
  id: 's1', label: 'Noël', phase: 'active', startsOn: '2026-12-22', endsOn: '2026-12-28', animals: [{ id: 'a1', name: 'Moka' }],
  instructions: null, contactName: 'Camille', contactPhone: '0612345678', vetName: 'Clinique', vetPhone: null, canCheck: true,
  revokedAt: null, lastViewedAt: null, createdAt: '2026-12-20T10:00:00.000Z', checks: 2,
  notes: [{ id: 'n1', note: 'Elle a mangé', animalId: 'a1', createdAt: '2026-12-22T10:00:00.000Z' }], ...over,
});

let shares: object[];
let failure: { status: number; code: string } | null;
const calls: { method: string; path: string; body?: unknown }[] = [];

beforeEach(() => {
  mockUser.current = { id: 'u1', isGuest: false };
  shares = [share()];
  failure = null;
  calls.length = 0;
  global.fetch = jest.fn(async (url: string, init: RequestInit = {}) => {
    const path = new URL(String(url), 'http://x').pathname;
    const method = init.method ?? 'GET';
    calls.push({ method, path, body: init.body ? JSON.parse(String(init.body)) : undefined });
    if (path.endsWith('/users/me/care-shares') && method === 'GET') return jsonResponse(shares);
    if (path.endsWith('/users/me/care-shares')) return failure ? jsonResponse({ code: failure.code }, failure.status) : jsonResponse({ share: share(), url: 'https://captivia.net/garde#abc' });
    if (path.endsWith('/users/me/animals')) return jsonResponse([{ id: 'a1', name: 'Moka', allergies: null, archivedAt: null }]);
    if (path.endsWith('/agenda/overview')) return jsonResponse({ today: '2026-12-22', timeZone: 'Europe/Paris', animals: [] });
    if (path.endsWith('/users/me/agenda')) return jsonResponse({ items: [] });
    return jsonResponse(share({ phase: 'revoked' }));
  }) as unknown as typeof fetch;
});

const open = async () => {
  renderFrench(<OwnerShares />);
  await settle();
  await settle();
};

it('montre l’ouverture, les coches, les mots, et arrête après confirmation', async () => {
  await open();
  const card = screen.getByRole('article', { name: 'Noël' });
  expect(within(card).getByText('Pas encore ouvert')).toBeTruthy();
  expect(within(card).getByText('Elle a mangé')).toBeTruthy();
  expect(within(card).getByText('1 mot reçu')).toBeTruthy();
  fireEvent.click(within(card).getByRole('button', { name: 'Arrêter' }));
  expect(screen.getByRole('alertdialog')).toBeTruthy();
  expect(calls.some((call) => call.path.endsWith('/revoke'))).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Arrêter la garde' }));
  await settle();
  expect(calls.some((call) => call.method === 'POST' && call.path.endsWith('/s1/revoke'))).toBe(true);
});

it('crée : contacts repris de la dernière garde, aperçu avant envoi, erreur traduite puis lien montré', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Préparer une garde' }));
  const dialog = within(screen.getByRole('dialog'));
  expect((dialog.getByLabelText('Votre numéro') as HTMLInputElement).value).toBe('0612345678');
  expect((dialog.getByRole('checkbox', { name: 'Moka' }) as HTMLInputElement).checked).toBe(true);
  fireEvent.click(dialog.getByRole('button', { name: 'Voir l’aperçu' }));
  expect(dialog.getByText('Indiquez le premier et le dernier jour.')).toBeTruthy();
  fireEvent.change(dialog.getByLabelText('Dernier jour'), { target: { value: '2026-12-28' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Voir l’aperçu' }));
  await settle();
  expect(dialog.getByText('Vous gardez Moka')).toBeTruthy();
  expect(calls.some((call) => call.method === 'POST')).toBe(false);

  failure = { status: 400, code: 'CARE_SHARE_LIMIT' };
  fireEvent.click(dialog.getByRole('button', { name: 'Créer le lien' }));
  await settle();
  expect(dialog.getByText(/Vous avez déjà 20 gardes ouvertes/)).toBeTruthy();

  failure = null;
  fireEvent.click(dialog.getByRole('button', { name: 'Créer le lien' }));
  await settle();
  expect(dialog.getByText('https://captivia.net/garde#abc')).toBeTruthy();
  const sent = calls.filter((call) => call.method === 'POST').at(-1)!.body;
  expect(sent).toMatchObject({ label: 'Garde de Moka', endsOn: '2026-12-28', animalIds: ['a1'], instructions: null, vetPhone: null, canCheck: true });
});

it('modifier enregistre sans aperçu ; nouveau lien et effacement se confirment', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Modifier ou prolonger' }));
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.change(dialog.getByLabelText('Dernier jour'), { target: { value: '2026-12-30' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Enregistrer' }));
  await settle();
  expect(calls.find((call) => call.method === 'PATCH')).toMatchObject({ body: { endsOn: '2026-12-30', startsOn: '2026-12-22' } });
  expect(screen.queryByRole('dialog')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Nouveau lien' }));
  expect(screen.getByText(/L’ancien lien cesse de répondre/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Créer un nouveau lien' }));
  await settle();
  expect(calls.some((call) => call.method === 'POST' && call.path.endsWith('/s1/link'))).toBe(true);
});

it('une garde passée s’efface après confirmation', async () => {
  shares = [share({ phase: 'ended' })];
  await open();
  expect(screen.getByRole('button', { name: 'Prolonger' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Effacer' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Effacer' }));
  await settle();
  expect(calls.some((call) => call.method === 'DELETE' && call.path.endsWith('/s1'))).toBe(true);
});

it('un invité reçoit l’invitation à créer un compte, sans appel', async () => {
  mockUser.current = { id: 'g', isGuest: true };
  await open();
  expect(screen.getByText(/Créez un compte pour envoyer un lien de garde/)).toBeTruthy();
  expect(calls).toEqual([]);
});

it('Aujourd’hui : encart seulement pendant une garde en cours, avec le dernier mot non vide', async () => {
  shares = [share({ notes: [{ id: 'n0', note: '  ', animalId: null, createdAt: '2026-12-22T12:00:00.000Z' }, ...share().notes] })];
  const first = renderFrench(<SitterBanner token="t" />);
  await settle();
  expect(screen.getByText('En cours : Noël')).toBeTruthy();
  expect(screen.getByText('Dernier mot : « Elle a mangé »')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Voir la garde' }).getAttribute('href')).toBe('/mes-animaux/garde');
  first.unmount();
  shares = [share({ phase: 'upcoming' })];
  const second = renderFrench(<SitterBanner token="t" />);
  await settle();
  expect(second.container.textContent).toBe('');
});

it('un soin coché par la personne qui garde le dit, avec l’heure', () => {
  renderFrench(
    <ul>
      <CareRow item={careItem({ status: 'done', sitter: { label: 'Noël', at: '2026-12-22T08:30:00.000Z' } })} timeZone="Europe/Paris" onToggle={() => undefined} />
    </ul>,
  );
  expect(screen.getByText('Fait par la personne qui garde · 09:30')).toBeTruthy();
});
