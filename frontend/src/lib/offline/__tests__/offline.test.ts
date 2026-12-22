/** Lecture hors ligne (docs/OFFLINE.md) : ce qui se conserve, pour qui, et quand la copie sert. */
import { api, authFetch, BACKEND_UNAVAILABLE_MESSAGE, OfflineError, SLOW_READ_MS } from '../../api';
import { errorKey } from '../../api-errors';
import { fetchAgenda } from '../../agenda';
import { API_URL } from '../../config';
import { readTarget } from '../policy';
import { closestAgenda, forgetLeftovers, forgetOfflineData, setReadStoreForTests } from '../reads';
import { getOfflineStatus, resetOfflineStatusForTests } from '../status';
import { MAX_BODY_LENGTH, SHARED_OWNER, type ReadStore, type StoredRead } from '../store';

const tokenOf = (sub: string) => `x.${Buffer.from(JSON.stringify({ sub, exp: 4102444800 })).toString('base64url')}.y`;
const ANNA = tokenOf('anna');
const BRUNO = tokenOf('bruno');
const ANIMALS = `${API_URL}/users/me/animals`;

/** Réponse minimale : jsdom n'a pas `Response`. */
class FakeResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly headers: { get: (name: string) => string | null };
  constructor(private readonly body: string, init: { status?: number; headers?: Record<string, string> } = {}) {
    this.headers = { get: (name) => init.headers?.[name] ?? null };
    this.status = init.status ?? 200;
    this.ok = this.status >= 200 && this.status < 300;
  }
  clone() {
    return new FakeResponse(this.body, { status: this.status });
  }
  async text() {
    return this.body;
  }
  async json() {
    return JSON.parse(this.body);
  }
}

let entries: Map<string, StoredRead>;
let storeBusy = false;
const memory: ReadStore = {
  get: async (key) => entries.get(key),
  siblings: async (owner, pathname) => [...entries.values()].filter((entry) => entry.owner === owner && entry.pathname === pathname),
  put: async (entry, allowed) => {
    if (allowed()) entries.set(entry.key, entry);
  },
  forget: async (keep) => {
    if (storeBusy) return false;
    for (const entry of [...entries.values()]) if (!keep.includes(entry.owner)) entries.delete(entry.key);
    return true;
  },
};

const fetchMock = global.fetch as jest.Mock;
const settle = async () => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};
const network = (online: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
const read = async (url: string, token: string) => (await authFetch(url, { headers: { Authorization: `Bearer ${token}` } })).json();

beforeEach(() => {
  (global as { Response?: unknown }).Response = FakeResponse;
  entries = new Map();
  storeBusy = false;
  setReadStoreForTests(memory);
  resetOfflineStatusForTests();
  fetchMock.mockReset();
  network(true);
  localStorage.clear();
  localStorage.setItem('token', ANNA);
});
afterEach(() => {
  setReadStoreForTests(null);
  delete (global as { Response?: unknown }).Response;
  jest.useRealTimers();
});

describe('liste des lectures conservées', () => {
  const target = (path: string, bearer = true, method = 'GET') => readTarget(`${API_URL}${path}`, API_URL, method, bearer);

  it.each(['/users/me/animals', '/users/me/animals/12/weights', '/users/me/animals/12/carnet/export', '/users/me/agenda?from=a&to=b', '/users/me/habitats', '/users/me/expenses?year=2026', '/users/me/animals/12/readings'])(
    'carnet et agenda : %s est rattaché au compte',
    (path) => expect(target(path)?.scope).toBe('account'),
  );
  it('les dangers domestiques sont partagés, sans compte', () => expect(target('/dangers?locale=fr', false)?.scope).toBe('shared'));
  it('une fiche d’espèce est partagée, sans compte', () => expect(target('/species/4/care-sheet?locale=fr', false)?.scope).toBe('shared'));
  it.each(['/users/me/animals/12/public-link', '/users/me/calendar-token', '/users/me/animals/12/share', '/auth/me', '/community/posts', '/admin/users'])(
    'jamais écrit sur l’appareil : %s',
    (path) => expect(target(path)).toBeNull(),
  );
  it('ni une écriture, ni une autre origine', () => {
    expect(target('/users/me/animals', true, 'POST')).toBeNull();
    expect(readTarget('https://exemple.test/users/me/animals', API_URL, 'GET', true)).toBeNull();
  });
  it('l’ordre des paramètres ne change pas l’entrée', () => {
    expect(target('/users/me/agenda?to=2&from=1')?.search).toBe(target('/users/me/agenda?from=1&to=2')?.search);
  });
});

describe('sans réseau', () => {
  it('les lectures d’un compte n’entrent pas dans le cache HTTP du navigateur, les fiches publiques si', async () => {
    fetchMock.mockResolvedValue(new FakeResponse('[1]'));
    await read(ANIMALS, ANNA);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ cache: 'no-store' });
    await api.getSpecies('4');
    expect(fetchMock.mock.calls[1][1]?.cache).not.toBe('no-store');
  });

  it('rend la dernière réponse et la date de la copie', async () => {
    fetchMock.mockResolvedValueOnce(new FakeResponse('[{"name":"Mochi"}]'));
    await read(ANIMALS, ANNA);
    await settle();
    const saved = [...entries.values()][0].savedAt;

    network(false);
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await read(ANIMALS, ANNA)).toEqual([{ name: 'Mochi' }]);
    expect(getOfflineStatus()).toMatchObject({ offline: true, unreachable: false, savedAt: saved });
  });

  it('API arrêtée (503) avec du réseau : la copie s’affiche, l’état le dit', async () => {
    fetchMock.mockResolvedValueOnce(new FakeResponse('[1]'));
    await read(ANIMALS, ANNA);
    await settle();
    fetchMock.mockResolvedValue(new FakeResponse('{}', { status: 503 }));
    expect(await read(ANIMALS, ANNA)).toEqual([1]);
    expect(getOfflineStatus()).toMatchObject({ offline: false, unreachable: true });
  });

  it('une réponse 404 n’est jamais remplacée par une copie', async () => {
    fetchMock.mockResolvedValueOnce(new FakeResponse('[1]'));
    await read(ANIMALS, ANNA);
    await settle();
    fetchMock.mockResolvedValue(new FakeResponse('{"message":"x"}', { status: 404 }));
    expect((await authFetch(ANIMALS, { headers: { Authorization: `Bearer ${ANNA}` } })).status).toBe(404);
  });

  it('une lecture jamais ouverte échoue avec une erreur dédiée', async () => {
    network(false);
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(read(`${ANIMALS}/9`, ANNA)).rejects.toMatchObject({ name: 'OfflineError', write: false });
  });

  it('une écriture est refusée et signalée, sans file d’attente', async () => {
    network(false);
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const write = authFetch(ANIMALS, { method: 'POST', body: '{}', headers: { Authorization: `Bearer ${ANNA}` } });
    await expect(write).rejects.toBeInstanceOf(OfflineError);
    await expect(write).rejects.toMatchObject({ write: true });
    expect(getOfflineStatus().refusedWrites).toBe(1);
    network(true);
    await settle();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('réseau lent', () => {
  it(`après ${SLOW_READ_MS} ms, la copie s’affiche sans attendre`, async () => {
    fetchMock.mockResolvedValueOnce(new FakeResponse('["avant"]'));
    await read(ANIMALS, ANNA);
    await settle();
    jest.useFakeTimers();
    fetchMock.mockReturnValue(new Promise(() => undefined));
    const pending = read(ANIMALS, ANNA);
    await jest.advanceTimersByTimeAsync(SLOW_READ_MS);
    expect(await pending).toEqual(['avant']);
  });

  it('une copie antérieure à la dernière écriture n’est pas montrée : la réponse est attendue', async () => {
    fetchMock.mockResolvedValueOnce(new FakeResponse('["avant"]'));
    await read(ANIMALS, ANNA);
    await settle();
    [...entries.values()].forEach((entry) => entries.set(entry.key, { ...entry, savedAt: entry.savedAt - 1000 }));
    fetchMock.mockResolvedValueOnce(new FakeResponse('{}'));
    await authFetch(ANIMALS, { method: 'POST', body: '{}', headers: { Authorization: `Bearer ${ANNA}` } });
    jest.useFakeTimers({ now: Date.now() });
    let answer: (value: FakeResponse) => void = () => undefined;
    fetchMock.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const pending = read(ANIMALS, ANNA);
    await jest.advanceTimersByTimeAsync(SLOW_READ_MS + 10);
    answer(new FakeResponse('["après"]'));
    expect(await pending).toEqual(['après']);
  });
});

describe('cloisonnement des comptes', () => {
  beforeEach(async () => {
    fetchMock.mockResolvedValueOnce(new FakeResponse('["Mochi"]'));
    await read(ANIMALS, ANNA);
    await settle();
    network(false);
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
  });

  it('un autre compte ne reçoit jamais la copie', async () => {
    localStorage.setItem('token', BRUNO);
    await expect(read(ANIMALS, BRUNO)).rejects.toBeInstanceOf(OfflineError);
  });

  it('ni une requête encore signée par l’ancien compte après un changement de session', async () => {
    localStorage.setItem('token', BRUNO);
    await expect(read(ANIMALS, ANNA)).rejects.toBeInstanceOf(OfflineError);
  });

  it('la déconnexion efface tout', async () => {
    await forgetOfflineData();
    expect(entries.size).toBe(0);
  });

  it('la connexion d’un compte efface les données des autres, pas les fiches partagées', async () => {
    entries.set('shared', { key: 'shared', owner: SHARED_OWNER, pathname: '/species/4', search: '', body: '{}', savedAt: Date.now() });
    await forgetOfflineData('bruno');
    expect([...entries.values()].map((entry) => entry.owner)).toEqual([SHARED_OWNER]);
  });

  it('un effacement interrompu est repris au lancement suivant, sans session', async () => {
    storeBusy = true;
    localStorage.removeItem('token');
    await forgetOfflineData();
    expect(entries.size).toBe(1);
    storeBusy = false;
    await forgetLeftovers();
    expect(entries.size).toBe(0);
    expect(localStorage).toHaveLength(0);
  });

  it('une réponse arrivée après la déconnexion n’est pas écrite', async () => {
    await forgetOfflineData();
    network(true);
    let answer: (value: FakeResponse) => void = () => undefined;
    fetchMock.mockReset().mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const pending = read(ANIMALS, ANNA);
    localStorage.clear();
    answer(new FakeResponse('["Mochi"]'));
    await pending;
    await settle();
    expect(entries.size).toBe(0);
  });

  it('une copie de plus de trente jours ne sert plus', async () => {
    const [entry] = [...entries.values()];
    entries.set(entry.key, { ...entry, savedAt: Date.now() - 31 * 86_400_000 });
    await expect(read(ANIMALS, ANNA)).rejects.toBeInstanceOf(OfflineError);
  });
});

describe('agenda du lendemain', () => {
  const held = (from: string, to: string, days: string[], savedAt = 1): StoredRead => ({
    key: from + to,
    owner: 'anna',
    pathname: '/users/me/agenda',
    search: `from=${from}&to=${to}`,
    body: JSON.stringify({ from, to, today: from, timeZone: 'Europe/Paris', items: days.map((day) => ({ day, status: 'pending' })), missed: [] }),
    savedAt,
  });
  beforeEach(() => jest.useFakeTimers({ now: new Date('2026-12-22T10:00:00Z'), doNotFake: ['setTimeout', 'clearTimeout', 'setImmediate', 'queueMicrotask', 'nextTick'] }));
  afterEach(() => jest.useRealTimers());

  it('la période de la veille sert, réduite aux jours demandés', () => {
    const entry = closestAgenda([held('2026-12-21', '2026-12-27', ['2026-12-21', '2026-12-22', '2026-12-27'])], 'from=2026-12-22&to=2026-12-28');
    expect(JSON.parse(entry!.body)).toMatchObject({ from: '2026-12-22', to: '2026-12-28', items: [{ day: '2026-12-22' }, { day: '2026-12-27' }] });
    expect(entry!.until).toBe('2026-12-27');
  });
  it('sans premier jour demandé : aujourd’hui dans le fuseau du compte, et la veille passe dans les oubliés', () => {
    const copy = { ...held('2026-12-21', '2026-12-29', ['2026-12-21', '2026-12-23']), search: 'to=2026-12-29&view=full&locale=fr' };
    const entry = closestAgenda([copy], 'locale=de&to=2026-12-30&view=full');
    expect(JSON.parse(entry!.body)).toMatchObject({
      from: '2026-12-22',
      today: '2026-12-22',
      items: [{ day: '2026-12-23' }],
      missed: [{ day: '2026-12-21' }],
    });
  });
  it('un agenda sans rappels ne répond pas à une demande de rappels, ni un animal pour un autre', () => {
    const copy = held('2026-12-22', '2026-12-28', ['2026-12-22']);
    expect(closestAgenda([copy], 'from=2026-12-22&to=2026-12-28&reminders=1')).toBeNull();
    expect(closestAgenda([copy], 'from=2026-12-22&to=2026-12-28&animalId=a1')).toBeNull();
  });
  it('une période qui recouvre moins de la moitié ne sert pas', () => {
    expect(closestAgenda([held('2026-12-01', '2026-12-07', ['2026-12-07'])], 'from=2026-12-06&to=2026-12-12')).toBeNull();
  });
});

it('api.* passe aussi par la copie : l’app native lit le même stockage', async () => {
  fetchMock.mockResolvedValueOnce(new FakeResponse('[{"id":"a"}]'));
  await api.getMyAnimals(ANNA);
  await settle();
  network(false);
  fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
  expect(await api.getMyAnimals(ANNA)).toEqual([{ id: 'a' }]);
});

describe('réponse incomplète et écritures', () => {
  class CutResponse extends FakeResponse {
    clone() {
      return new CutResponse('');
    }
    async text(): Promise<string> {
      throw new TypeError('Failed to fetch');
    }
    json(): Promise<never> {
      return Promise.reject(new TypeError('Failed to fetch'));
    }
  }

  it('corps coupé en route : la copie, sinon une erreur, jamais une liste vide', async () => {
    fetchMock.mockResolvedValue(new CutResponse(''));
    await expect(api.getMyAnimals(ANNA)).rejects.toThrow(BACKEND_UNAVAILABLE_MESSAGE);
    fetchMock.mockResolvedValueOnce(new FakeResponse('["Mochi"]'));
    await read(ANIMALS, ANNA);
    await settle();
    expect(await read(ANIMALS, ANNA)).toEqual(['Mochi']);
  });

  const write = () => authFetch(`${API_URL}/users/me/animals`, { method: 'POST', body: '{}', headers: { Authorization: `Bearer ${ANNA}` } });

  it('sans réseau, une écriture n’est pas envoyée', async () => {
    network(false);
    await expect(write()).rejects.toMatchObject({ name: 'OfflineError', write: true, sent: false });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getOfflineStatus()).toMatchObject({ refusedWrites: 1, lastWriteSent: false });
  });

  it('réseau perdu après l’envoi : on ne prétend pas que rien n’est enregistré', async () => {
    fetchMock.mockImplementationOnce(async () => {
      network(false);
      throw new TypeError('Failed to fetch');
    });
    const error = await write().catch((err: unknown) => err);
    expect(errorKey(error)).toBe('apiErrors.offlineSent');
    expect(getOfflineStatus()).toMatchObject({ refusedWrites: 1, lastWriteSent: true });
  });

  it('agenda conservé plus court que la période demandée : son dernier jour est connu', async () => {
    fetchMock.mockResolvedValueOnce(new FakeResponse('{"items":[]}'));
    await fetchAgenda(ANNA, { from: '2026-12-01', to: '2026-12-30' });
    await settle();
    fetchMock.mockResolvedValue(new FakeResponse('{}', { status: 503 }));
    expect(await fetchAgenda(ANNA, { from: '2026-12-08', to: '2027-01-06' })).toMatchObject({ savedCopy: true });
    expect(getOfflineStatus().heldUntil).toBe('2026-12-30');
  });

  it('liste trop lourde : gardée sans ses photos', async () => {
    const heavy = JSON.stringify([{ name: 'Mochi', photo: 'data:image/webp;base64,AAAA', photos: [`data:image/webp;base64,${'A'.repeat(MAX_BODY_LENGTH)}`] }]);
    fetchMock.mockResolvedValueOnce(new FakeResponse(heavy));
    await read(ANIMALS, ANNA);
    await settle();
    expect(JSON.parse([...entries.values()][0].body)).toEqual([{ name: 'Mochi', photo: null, photos: [] }]);
  });
});
