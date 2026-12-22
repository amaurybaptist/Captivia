import { act, renderHook } from '@testing-library/react';

const mockLogin = jest.fn();
const mockStart = jest.fn(async () => ({ accessToken: 'neuf', refreshToken: 'r', user: { id: 'u2' } }));
const mockSettled = jest.fn(async () => undefined);
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ login: mockLogin }) }));
jest.mock('@/lib/guest', () => ({ startGuestSession: () => mockStart() }));
jest.mock('@/lib/platform', () => {
  const actual = jest.requireActual('@/lib/platform');
  return { ...actual, tokenStorage: { ...actual.tokenStorage, settled: () => mockSettled() } };
});

import { REFRESH_TOKEN_KEY, TOKEN_KEY, USER_KEY } from '@/lib/session';
import { useStartGuest } from '../useStartGuest';

const keep = () => [TOKEN_KEY, REFRESH_TOKEN_KEY, USER_KEY].forEach((key) => localStorage.setItem(key, 'ancien'));

beforeEach(() => {
  localStorage.clear();
  jest.clearAllMocks();
});

it('la session d’invité de l’appareil, lue en retard, est reprise au lieu d’être remplacée', async () => {
  mockSettled.mockImplementationOnce(async () => keep());
  const { result } = renderHook(() => useStartGuest());
  await act(async () => expect(await result.current.start()).toBe(true));
  expect(mockStart).not.toHaveBeenCalled();
  expect(mockLogin).not.toHaveBeenCalled();
});

it('session déjà relue, en cours de renouvellement : elle n’est pas remplacée', async () => {
  keep();
  const { result } = renderHook(() => useStartGuest());
  await act(async () => expect(await result.current.start()).toBe(true));
  expect(mockStart).not.toHaveBeenCalled();
});

it('appareil sans session : un compte d’invité est créé', async () => {
  const { result } = renderHook(() => useStartGuest());
  await act(async () => expect(await result.current.start()).toBe(true));
  expect(mockLogin).toHaveBeenCalledWith('neuf', { id: 'u2' }, 'r');
});
