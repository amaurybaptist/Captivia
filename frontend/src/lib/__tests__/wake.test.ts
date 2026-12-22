/** L'hébergement de l'API s'endort : la première visite attend son réveil, sans doubler aucune écriture. */
import { act, renderHook } from '@testing-library/react';
import { api, isBackendUnavailable, waitForApi } from '../api';
import { startGuestSession } from '../guest';
import { useApiWaking, WAKE_LIMIT_MS } from '../wake';

global.fetch = jest.fn();
const fetchMock = () => global.fetch as jest.Mock;

const reply = (status: number, body: unknown = {}) => ({ ok: status >= 200 && status < 300, status, statusText: '', json: async () => body });
const guest = { accessToken: 'a', user: { id: 'g' } };

/** API qui ne répond qu'après `wakesAfterMs` : chaque demande restée sans réponse expire. */
function sleepingApi(wakesAfterMs: number) {
  const wakesAt = Date.now() + wakesAfterMs;
  const posts: string[] = [];
  fetchMock().mockImplementation((url: string, init?: RequestInit) => {
    if (init?.method === 'POST') posts.push(url);
    if (Date.now() >= wakesAt) {
      if (url.endsWith('/health')) return Promise.resolve(reply(200));
      return Promise.resolve(reply(200, url.endsWith('/auth/guest') ? guest : { key: 1 }));
    }
    return new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), 10_000));
  });
  return posts;
}

const pass = async (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
const online = (value: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, value });

beforeEach(() => {
  jest.useFakeTimers();
  fetchMock().mockReset();
  localStorage.clear();
});
afterEach(async () => {
  await jest.runOnlyPendingTimersAsync();
  jest.useRealTimers();
  online(true);
});

describe('réveil de l’API', () => {
  it('le dit après quatre secondes, puis ouvre l’essai une fois l’API debout, avec une seule création', async () => {
    const posts = sleepingApi(40_000);
    const { result } = renderHook(() => useApiWaking());
    const first = startGuestSession('fr');
    const second = startGuestSession('fr');

    await pass(3_000);
    expect(result.current).toBe(false);
    await pass(2_000);
    expect(result.current).toBe(true);
    expect(posts).toEqual([]);

    await pass(45_000);
    await expect(first).resolves.toMatchObject(guest);
    await expect(second).resolves.toMatchObject(guest);
    expect(posts).toHaveLength(1);
    expect(result.current).toBe(false);
  });

  it('rejoue une lecture restée sans réponse, une fois', async () => {
    sleepingApi(40_000);
    const read = api.getSpecies('1');
    await pass(60_000);
    await expect(read).resolves.toEqual({ key: 1 });
    expect(fetchMock().mock.calls.filter(([url]) => String(url).endsWith('/species/1'))).toHaveLength(2);
  });

  it('rejoue une lecture refusée par le relais (503)', async () => {
    let calls = 0;
    fetchMock().mockImplementation((url: string) => Promise.resolve(url.endsWith('/health') ? reply(200) : reply(calls++ ? 200 : 503, { key: 1 })));
    await expect(api.getSpecies('1')).resolves.toEqual({ key: 1 });
  });

  it('ne rejoue jamais une écriture', async () => {
    sleepingApi(40_000);
    const write = api.resendVerification('jeton').catch((error) => error);
    await pass(60_000);
    expect(isBackendUnavailable(await write)).toBe(true);
    expect(fetchMock()).toHaveBeenCalledTimes(1);
  });

  it('renonce après la limite, et « Réessayer » repart de zéro', async () => {
    const posts = sleepingApi(10 * WAKE_LIMIT_MS);
    const failed = startGuestSession().catch((error) => error);
    await pass(WAKE_LIMIT_MS + 15_000);
    expect(isBackendUnavailable(await failed)).toBe(true);
    expect(posts).toEqual([]);

    sleepingApi(0);
    await expect(startGuestSession()).resolves.toMatchObject(guest);
  });

  it('échoue aussitôt hors ligne ou quand la connexion est refusée', async () => {
    online(false);
    await expect(waitForApi()).resolves.toBe(false);
    expect(fetchMock()).not.toHaveBeenCalled();

    online(true);
    fetchMock().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(waitForApi()).resolves.toBe(false);
    expect(fetchMock()).toHaveBeenCalledTimes(1);
  });
});
