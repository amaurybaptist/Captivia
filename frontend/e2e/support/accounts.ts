import type { Page, Route } from '@playwright/test';
import { API_ORIGIN } from './mock-api';

/** Comptes simulés aux données reconnaissables, pour prouver qu'aucune ne passe d'un compte à l'autre. */
export interface Account {
  id: string;
  email: string | null;
  animal: string;
  animalId: string;
  care: string;
}

export const ANNA: Account = { id: 'compte-anna', email: 'anna@captivia.test', animal: 'Zephyrine', animalId: 'animal-de-anna', care: 'Vermifuge de Zephyrine' };
export const BRUNO: Account = { id: 'compte-bruno', email: 'bruno@captivia.test', animal: 'Balthazar', animalId: 'animal-de-bruno', care: 'Brossage de Balthazar' };
export const GUEST: Account = { id: 'compte-invite', email: null, animal: 'Capucine', animalId: 'animal-de-invite', care: 'Pesée de Capucine' };
const ACCOUNTS = [ANNA, BRUNO, GUEST];

/** Tout ce qui trahirait un compte s'il restait lisible. */
export const tracesOf = (account: Account) => [account.id, account.animal, account.animalId, ...(account.email ? [account.email] : [])];

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
export const jwtFor = (account: Account, exp = 4102444800) => `${encode({ alg: 'none' })}.${encode({ sub: account.id, exp })}.signature`;
export const userOf = (account: Account) => ({ id: account.id, email: account.email, isGuest: account.email === null, locale: 'fr', isPremium: false, emailVerified: true });

function accountOf(route: Route): Account | undefined {
  const token = (route.request().headers().authorization ?? '').replace(/^Bearer\s+/, '');
  try {
    const { sub } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as { sub: string };
    return ACCOUNTS.find((account) => account.id === sub);
  } catch {
    return undefined;
  }
}

export interface AccountsApi {
  /** Comptes dont la session est refusée par le serveur (expirée, révoquée, compte supprimé). */
  revoked: Set<string>;
  /** Retient les réponses des animaux de ce compte jusqu'à l'appel de `release`. */
  hold(account: Account): { arrived: Promise<void>; release: () => void };
  /** Écritures reçues, avec le compte dont elles portent le jeton. */
  writes: { method: string; path: string; account: string | undefined }[];
}

/** À poser sur chaque onglet, après l'API simulée : les routes non citées ici lui reviennent. */
export async function installAccounts(page: Page): Promise<AccountsApi> {
  const holds = new Map<string, { gate: Promise<void>; arrive: () => void }>();
  const api: AccountsApi = {
    revoked: new Set(),
    writes: [],
    hold(account) {
      let release = () => undefined as void;
      let arrive = () => undefined as void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const arrived = new Promise<void>((resolve) => (arrive = resolve));
      holds.set(account.id, { gate, arrive });
      return { arrived, release };
    },
  };
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': '*' };
  const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => undefined);

  await page.route(`${API_ORIGIN}/**`, async (route) => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    if (request.method() === 'OPTIONS') return route.fallback();
    if (pathname === '/auth/login') {
      const { email } = request.postDataJSON() as { email: string };
      const account = ACCOUNTS.find((candidate) => candidate.email === email);
      return account ? json(route, 200, { accessToken: jwtFor(account), refreshToken: `refresh-${account.id}`, user: userOf(account) }) : json(route, 401, {});
    }
    if (pathname === '/auth/refresh') {
      const { refreshToken } = request.postDataJSON() as { refreshToken: string };
      const account = ACCOUNTS.find((candidate) => refreshToken === `refresh-${candidate.id}`);
      if (!account || api.revoked.has(account.id)) return json(route, 401, {});
      return json(route, 200, { accessToken: jwtFor(account), refreshToken });
    }
    if (pathname === '/auth/logout') return json(route, 200, {});
    const account = accountOf(route);
    if (!account) return route.fallback();
    if (!['GET', 'HEAD'].includes(request.method())) api.writes.push({ method: request.method(), path: pathname, account: account.id });
    if (api.revoked.has(account.id)) return json(route, 401, { message: 'Unauthorized' });
    const animal = { id: account.animalId, name: account.animal, speciesId: 2435099, speciesName: 'Boa constrictor', photos: [], notes: `Carnet de ${account.animal}` };
    if (pathname === '/auth/me') return json(route, 200, userOf(account));
    if (pathname === '/users/me/animals' && request.method() === 'GET') {
      const held = holds.get(account.id);
      if (held) {
        held.arrive();
        await held.gate;
      }
      return json(route, 200, [animal]);
    }
    if (pathname === `/users/me/animals/${account.animalId}` && request.method() === 'GET') return json(route, 200, animal);
    if (pathname === '/users/me/agenda') {
      const day = new Date().toLocaleDateString('sv-SE');
      const item = { id: `a-${account.id}`, date: new Date().toISOString(), day, allDay: true, type: 'routine', animalId: account.animalId, animalName: account.animal, title: account.care, detail: null, status: 'pending', sourceId: 's' };
      return json(route, 200, { from: searchParams.get('from') ?? day, to: searchParams.get('to') ?? day, items: [item], truncated: false });
    }
    return route.fallback();
  });
  return api;
}

/** Ouvre la session d'un compte avant le premier script de la page, une fois par navigateur. */
export async function openSession(page: Page, account: Account, exp?: number): Promise<void> {
  await page.addInitScript(
    (session) => {
      if (localStorage.getItem('__e2e_signed_in')) return;
      localStorage.setItem('__e2e_signed_in', '1');
      for (const [key, value] of Object.entries(session)) localStorage.setItem(key, value);
    },
    { user: JSON.stringify(userOf(account)), refreshToken: `refresh-${account.id}`, token: jwtFor(account, exp) },
  );
}
