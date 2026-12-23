import { act, render } from '@testing-library/react';

const mockNative = new Map<string, string>();
let mockGate: Promise<void> = Promise.resolve();
const mockPush = jest.fn();
const mockClearReminders = jest.fn(async () => undefined);
const mockListener = async () => ({ remove: async () => undefined });
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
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
jest.mock('@capacitor/app', () => ({
  App: {
    getLaunchUrl: async () => undefined,
    addListener: async (name: string, notify: (result: unknown) => void) => {
      if (name === 'appRestoredResult') {
        setTimeout(() => notify({ pluginId: 'Camera', methodName: 'getPhoto', success: true, data: { webPath: 'https://localhost/p.jpg' } }), 0);
      }
      return { remove: async () => undefined };
    },
  },
}));
jest.mock('@capacitor/local-notifications', () => ({ LocalNotifications: { addListener: () => mockListener() } }));
jest.mock('@capacitor/push-notifications', () => ({ PushNotifications: { addListener: () => mockListener() } }));
jest.mock('@/lib/local-reminders', () => ({
  syncLocalReminders: async () => ({ outcome: 'error' }),
  clearLocalReminders: () => mockClearReminders(),
}));
jest.mock('@/lib/purchases', () => ({ syncPurchasesUser: async () => undefined }));
jest.mock('@/lib/native-appearance', () => ({ followAppearance: () => () => undefined }));
jest.mock('@/components/native/useReminderTexts', () => ({ useReminderTexts: () => ({}) }));
jest.mock('@/components/native/NotificationPrimer', () => ({ NotificationPrimer: () => null }));

import { AuthProvider } from '@/contexts/AuthContext';
import { NativeBridgeEffects } from '../native/NativeBridge';

const wait = (ms: number) => act(async () => void (await new Promise((resolve) => setTimeout(resolve, ms))));

async function restart() {
  let release = () => undefined as void;
  mockGate = new Promise<void>((resolve) => (release = resolve));
  (global.fetch as jest.Mock)
    .mockReset()
    .mockImplementation(async (url: string) =>
      url.includes('p.jpg') ? { ok: true, blob: async () => new Blob(['photo']) } : { ok: false, status: 503 },
    );
  mockNative.set('captivia.photo.pending', JSON.stringify({ userId: 'u', target: { kind: 'new-animal' }, at: Date.now() }));
  const view = render(
    <AuthProvider>
      <NativeBridgeEffects />
    </AuthProvider>,
  );
  await wait(2_300);
  expect(mockPush).not.toHaveBeenCalled();
  release();
  await wait(300);
  view.unmount();
}

beforeEach(() => {
  mockNative.clear();
  mockPush.mockClear();
  mockClearReminders.mockClear();
  localStorage.clear();
});

it('session lue après le délai de garde : la photo reprise ouvre quand même son écran', async () => {
  mockNative.set('token', `x.${btoa(JSON.stringify({ exp: 9_999_999_999 }))}.y`);
  mockNative.set('refreshToken', 'r');
  mockNative.set('user', JSON.stringify({ id: 'u' }));
  await restart();
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush.mock.calls[0][0]).toContain('/mes-animaux');
}, 10_000);

it('aucune session sur l’appareil : la photo n’est attribuée à personne et sa note est effacée', async () => {
  await restart();
  expect(mockPush).not.toHaveBeenCalled();
  expect(mockNative.has('captivia.photo.pending')).toBe(false);
}, 10_000);

it('session lue après le délai de garde : les rappels programmés restent ; sans session, ils partent', async () => {
  mockNative.set('token', `x.${btoa(JSON.stringify({ exp: 9_999_999_999 }))}.y`);
  mockNative.set('refreshToken', 'r');
  mockNative.set('user', JSON.stringify({ id: 'u' }));
  await restart();
  expect(mockClearReminders).not.toHaveBeenCalled();

  mockNative.clear();
  localStorage.clear();
  mockPush.mockClear();
  await restart();
  expect(mockClearReminders).toHaveBeenCalledTimes(1);
}, 15_000);
