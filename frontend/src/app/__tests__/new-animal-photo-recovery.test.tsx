import { act, render, screen } from '@testing-library/react';

const mockNotes = new Map<string, string>();
jest.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: mockNotes.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => void mockNotes.set(key, value),
    remove: async ({ key }: { key: string }) => void mockNotes.delete(key),
  },
}));
jest.mock('@/lib/platform', () => ({ ...jest.requireActual('@/lib/platform'), isNative: () => true }));
jest.mock('@/lib/api', () => ({
  ...jest.requireActual('@/lib/api'),
  api: new Proxy({}, {
    get: (_target, name) => async () => (name === 'getAllAnimals' ? [{ id: 'a1', name: 'Kaa', speciesId: 7, photos: [] }] : []),
  }),
}));
jest.mock('@/lib/agenda', () => ({ ...jest.requireActual('@/lib/agenda'), fetchAgenda: async () => ({ items: [] }) }));
const mockSession = { user: { id: 'u1', isPremium: true }, token: 'jeton', isLoading: false };
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => mockSession }));
const mockRouter = { push: jest.fn(), replace: jest.fn() };
jest.mock('@/i18n/navigation', () => ({
  useRouter: () => mockRouter,
  usePathname: () => '/mes-animaux',
  Link: ({ children }: { children: React.ReactNode }) => <a href="#lien">{children}</a>,
}));

import TodayPage from '@/app/[locale]/(app)/mes-animaux/page';
import { dropRecoveredPhoto, recoverPhoto, rememberPhoto } from '@/lib/pending-photo';

const recover = async () => {
  await rememberPhoto('u1', { kind: 'new-animal' });
  await recoverPhoto({ pluginId: 'Camera', methodName: 'getPhoto', success: true, data: { webPath: 'https://localhost/p.jpg' } }, 'u1');
};

beforeEach(() => {
  dropRecoveredPhoto();
  (global.fetch as jest.Mock).mockReset().mockResolvedValue({ ok: true, blob: async () => new Blob(['photo']) });
});

it('photo reprise avant le chargement des animaux : le formulaire s’ouvre', async () => {
  await recover();
  render(<TodayPage />);
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
});

it('photo reprise après le chargement des animaux : le formulaire s’ouvre aussi', async () => {
  render(<TodayPage />);
  await screen.findByRole('heading', { level: 1 });
  await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 100))));
  expect(screen.queryByRole('dialog')).toBeNull();
  await act(recover);
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
});
