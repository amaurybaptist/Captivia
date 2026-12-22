import { act, renderHook, waitFor } from '@testing-library/react';
import { useStartGuest } from '@/components/guest/useStartGuest';
import { AuthProvider, useAuth } from '../AuthContext';

const jwt = `x.${btoa(JSON.stringify({ exp: 9_999_999_999 }))}.y`;

it.each([
  ['jeton écrit en premier', ['token', 'refreshToken', 'user']],
  ['compte écrit en premier', ['user', 'refreshToken', 'token']],
])('session ouverte dans un autre onglet (%s) : reprise ici, sans créer d’invité', async (_name, order) => {
  localStorage.clear();
  const request = (global.fetch as jest.Mock).mockReset().mockRejectedValue(new TypeError('réseau'));
  const { result } = renderHook(() => ({ auth: useAuth(), guest: useStartGuest() }), { wrapper: AuthProvider });
  await waitFor(() => expect(result.current.auth.isLoading).toBe(false));

  const session: Record<string, string> = { token: jwt, refreshToken: 'r', user: JSON.stringify({ id: 'u', isGuest: true }) };
  for (const key of order) {
    localStorage.setItem(key, session[key]);
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key, newValue: session[key] })));
  }
  expect(result.current.auth.user?.id).toBe('u');
  expect(result.current.auth.token).toBe(jwt);
  await act(async () => expect(await result.current.guest.start()).toBe(true));
  expect(request).not.toHaveBeenCalled();
});
