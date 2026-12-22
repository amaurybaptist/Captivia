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

import { TOKEN_KEY } from '@/lib/session';
import { useStartGuest } from '../useStartGuest';

beforeEach(() => {
  localStorage.clear();
  jest.clearAllMocks();
});

it('la session d’invité de l’appareil, lue en retard, est reprise au lieu d’être remplacée', async () => {
  mockSettled.mockImplementationOnce(async () => localStorage.setItem(TOKEN_KEY, 'ancien'));
  const { result } = renderHook(() => useStartGuest());
  await act(async () => expect(await result.current.start()).toBe(true));
  expect(mockStart).not.toHaveBeenCalled();
  expect(mockLogin).not.toHaveBeenCalled();
});

it('appareil sans session : un compte d’invité est créé', async () => {
  const { result } = renderHook(() => useStartGuest());
  await act(async () => expect(await result.current.start()).toBe(true));
  expect(mockLogin).toHaveBeenCalledWith('neuf', { id: 'u2' }, 'r');
});
