import { deleteMyAccount, exportMyData } from '../account-api';
import { API_URL } from '../config';

global.fetch = jest.fn();
const fetchMock = () => global.fetch as jest.Mock;

describe('account-api', () => {
  const logoutListener = jest.fn();

  beforeEach(() => {
    fetchMock().mockReset();
    logoutListener.mockClear();
    window.addEventListener('auth:logout', logoutListener);
  });
  afterEach(() => window.removeEventListener('auth:logout', logoutListener));

  it("utilise l'API_URL normalisée de config et un signal de timeout", async () => {
    fetchMock().mockResolvedValue({ ok: true, blob: async () => new Blob(['{}']) });
    await exportMyData('tok');
    const [url, init] = fetchMock().mock.calls[0];
    expect(url).toBe(`${API_URL}/users/me/export`);
    expect(init.signal).toBeDefined();
  });

  it('DELETE 401 (mot de passe incorrect) lève AccountApiError sans émettre auth:logout', async () => {
    // Le code de l'API distingue « mauvais mot de passe » de « jeton expiré » (même statut 401).
    const refused = {
      ok: false,
      status: 401,
      json: async () => ({ message: 'Mot de passe incorrect', code: 'INVALID_PASSWORD' }),
    };
    fetchMock().mockResolvedValue({ ...refused, clone: () => refused });
    await expect(deleteMyAccount('tok', 'bad')).rejects.toMatchObject({
      name: 'AccountApiError',
      status: 401,
      code: 'INVALID_PASSWORD',
    });
    expect(fetchMock()).toHaveBeenCalledTimes(1);
    expect(logoutListener).not.toHaveBeenCalled();
  });

  it('DELETE avec un jeton expiré : la session est renouvelée puis la suppression rejouée', async () => {
    localStorage.setItem('token', 'expired');
    localStorage.setItem('refreshToken', 'refresh-1');
    const calls: string[] = [];
    fetchMock().mockImplementation(async (url: string, init: RequestInit) => {
      if (url.endsWith('/auth/refresh'))
        return { ok: true, status: 200, json: async () => ({ accessToken: 'fresh', refreshToken: 'refresh-2' }) };
      const auth = (init.headers as Record<string, string>).Authorization;
      calls.push(auth);
      return auth === 'Bearer fresh'
        ? { ok: true, status: 200, json: async () => ({}) }
        : { ok: false, status: 401, json: async () => ({ message: 'Unauthorized' }) };
    });
    await deleteMyAccount('expired', 'good');
    expect(calls).toEqual(['Bearer expired', 'Bearer fresh']);
    expect(logoutListener).not.toHaveBeenCalled();
    localStorage.clear();
  });

  it('erreur réseau -> AccountApiError status 0', async () => {
    fetchMock().mockRejectedValue(new TypeError('fetch failed'));
    await expect(deleteMyAccount('tok', 'x')).rejects.toMatchObject({ status: 0 });
  });
});
