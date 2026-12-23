import { act, renderHook, waitFor } from '@testing-library/react';

const mockNative = new Map<string, string>();
let mockRelease: () => void = () => undefined;
const mockGate = new Promise<void>((resolve) => {
  mockRelease = resolve;
});
jest.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' },
  registerPlugin: () => ({}),
}));
jest.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => {
      await mockGate;
      return { value: mockNative.get(key) ?? null };
    },
    set: async ({ key, value }: { key: string; value: string }) => void mockNative.set(key, value),
    remove: async ({ key }: { key: string }) => void mockNative.delete(key),
  },
}));

import { useStartGuest } from '@/components/guest/useStartGuest';
import { AuthProvider, useAuth } from '../AuthContext';

const expired = `x.${btoa(JSON.stringify({ exp: 1000 }))}.y`;

it('session d’invité relue en retard et renouvellement lent : l’essai sans compte ne la remplace pas, ses copies restent', async () => {
  localStorage.setItem('captivia.offlineHeld', '1');
  mockNative.set('token', expired);
  mockNative.set('refreshToken', 'ancien');
  mockNative.set('user', JSON.stringify({ id: 'ancien', isGuest: true }));
  const called: string[] = [];
  (global.fetch as jest.Mock).mockReset().mockImplementation((url: string) => {
    called.push(url);
    return new Promise(() => undefined);
  });

  const { result } = renderHook(() => ({ auth: useAuth(), guest: useStartGuest() }), { wrapper: AuthProvider });
  await waitFor(() => expect(result.current.auth.isLoading).toBe(false), { timeout: 4_000 });
  await act(async () => {
    mockRelease();
    await new Promise((resolve) => setTimeout(resolve, 100));
  });
  expect(result.current.auth.isLoading).toBe(true);
  // Témoin des copies hors ligne : effacé par `forgetLeftovers` quand l'appareil n'a vraiment plus de session.
  expect(localStorage.getItem('captivia.offlineHeld')).toBe('1');
  await act(async () => expect(await result.current.guest.start()).toBe(true));

  expect(called.some((url) => url.includes('/auth/guest'))).toBe(false);
  expect(mockNative.get('refreshToken')).toBe('ancien');
  await waitFor(() => expect(result.current.auth.user?.id).toBe('ancien'), { timeout: 4_000 });
}, 15_000);
