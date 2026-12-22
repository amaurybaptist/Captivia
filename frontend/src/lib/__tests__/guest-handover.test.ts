import { ApiError } from '../api';
import { claimGuest } from '../guest';
import { handOverGuest, latestGuestToken } from '../guest-handover';

jest.mock('../guest', () => ({ ...jest.requireActual('../guest'), claimGuest: jest.fn() }));
const claim = claimGuest as jest.Mock;

const refusal = (status: number, code?: string) => new ApiError(status, 'refus', code);

describe('animal d’un invité à la connexion', () => {
  beforeEach(() => {
    claim.mockReset();
    localStorage.clear();
    localStorage.setItem('refreshToken', 'guest-refresh');
  });

  it('rejoint le compte, avec la session du compte et le jeton de l’invité', async () => {
    claim.mockResolvedValue([{ id: 'a1', name: 'Rex' }]);
    await expect(handOverGuest('account-token')).resolves.toEqual({ kind: 'claimed', animals: [{ id: 'a1', name: 'Rex' }] });
    expect(claim).toHaveBeenCalledWith('account-token', 'guest-refresh');
  });

  it('sans animal ou session déjà effacée : la connexion suit son cours', async () => {
    claim.mockResolvedValue([]);
    await expect(handOverGuest('t')).resolves.toEqual({ kind: 'none' });
    claim.mockRejectedValue(refusal(400, 'GUEST_SESSION_INVALID'));
    await expect(handOverGuest('t')).resolves.toEqual({ kind: 'none' });
    localStorage.removeItem('refreshToken');
    claim.mockClear();
    await expect(handOverGuest('t')).resolves.toEqual({ kind: 'none' });
    expect(claim).not.toHaveBeenCalled();
  });

  it('formule pleine : le jeton est rendu, rien n’est perdu', async () => {
    claim.mockRejectedValue(refusal(403, 'ANIMAL_LIMIT'));
    await expect(handOverGuest('t')).resolves.toEqual({ kind: 'full', guestRefreshToken: 'guest-refresh' });
  });

  it('API injoignable : rattachement remis à plus tard, jeton gardé', async () => {
    claim.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(handOverGuest('t')).resolves.toEqual({ kind: 'postponed', guestRefreshToken: 'guest-refresh' });
    claim.mockRejectedValue(refusal(503));
    await expect(handOverGuest('t')).resolves.toMatchObject({ kind: 'postponed' });
  });
});

describe('jeton d’invité à garder', () => {
  beforeEach(() => localStorage.clear());

  it('le plus récent, si l’appareil porte encore cet invité', () => {
    localStorage.setItem('user', JSON.stringify({ id: 'g1', isGuest: true }));
    localStorage.setItem('refreshToken', 'neuf');
    expect(latestGuestToken('g1', 'ancien')).toBe('neuf');
  });

  it('jamais celui d’une autre session, ouverte entre-temps dans un autre onglet', () => {
    localStorage.setItem('user', JSON.stringify({ id: 'u9' }));
    localStorage.setItem('refreshToken', 'autre-compte');
    expect(latestGuestToken('g1', 'ancien')).toBe('ancien');
    localStorage.setItem('user', '{illisible');
    expect(latestGuestToken('g1', 'ancien')).toBe('ancien');
  });
});
