import { act, renderHook, waitFor } from '@testing-library/react';
import type { PhotoTarget, RestoredResult } from '../pending-photo';

const store = new Map<string, string>();
const steps: string[] = [];
jest.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: store.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => {
      steps.push('note');
      store.set(key, value);
    },
    remove: async ({ key }: { key: string }) => {
      steps.push('efface');
      store.delete(key);
    },
  },
}));
const mockGetPhoto = jest.fn();
jest.mock('@capacitor/camera', () => ({
  Camera: { getPhoto: () => mockGetPhoto() },
  CameraResultType: { Uri: 'uri' },
  CameraSource: { Prompt: 'PROMPT' },
}));
jest.mock('../platform', () => ({ ...jest.requireActual('../platform'), isNative: () => true }));
let mockUser: { id: string } | null = { id: 'u1' };
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));

import { usePhotoPicker } from '@/components/usePhotoPicker';
import {
  PENDING_PHOTO_MAX_AGE_MS,
  dropRecoveredPhoto,
  onRecoveredPhoto,
  recoverPhoto,
  rememberPhoto,
  whenPhotoRecovered,
} from '../pending-photo';

const animal: PhotoTarget = { kind: 'animal', id: 'a1' };
const photo = new Blob(['photo'], { type: 'image/jpeg' });
const restored: RestoredResult = { pluginId: 'Camera', methodName: 'getPhoto', success: true, data: { webPath: 'https://localhost/_capacitor_file_/p.jpg' } };

beforeEach(() => {
  store.clear();
  steps.length = 0;
  dropRecoveredPhoto();
  mockUser = { id: 'u1' };
  mockGetPhoto.mockReset();
  (global.fetch as jest.Mock).mockReset().mockResolvedValue({ ok: true, blob: async () => photo });
});
afterEach(() => jest.restoreAllMocks());

describe('reprise au redémarrage', () => {
  it('même compte, note récente : la photo revient à l’écran qui l’attendait, une seule fois', async () => {
    await rememberPhoto('u1', animal);
    await expect(recoverPhoto(restored, 'u1')).resolves.toBe('/mes-animaux/a1');
    expect(store.size).toBe(0);

    const other = jest.fn();
    const receive = jest.fn();
    const stops = [
      onRecoveredPhoto('u1', { kind: 'animal', id: 'a2' }, other),
      onRecoveredPhoto('u1', { kind: 'post' }, other),
      onRecoveredPhoto('u2', animal, other),
      onRecoveredPhoto('u1', animal, receive),
      onRecoveredPhoto('u1', animal, receive),
    ];
    stops.forEach((stop) => stop());
    expect(other).not.toHaveBeenCalled();
    expect(receive.mock.calls).toEqual([[photo]]);
  });

  it.each([
    ['autre compte', 'u2', 0, restored],
    ['personne de connecté', null, 0, restored],
    ['note périmée', 'u1', PENDING_PHOTO_MAX_AGE_MS + 1, restored],
    ['horloge reculée', 'u1', -1000, restored],
    ['prise de vue annulée', 'u1', 0, { ...restored, success: false }],
  ])('%s : photo ignorée, note effacée', async (_label, userId, elapsed, result) => {
    await rememberPhoto('u1', animal);
    const now = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(now + elapsed);
    await expect(recoverPhoto(result as RestoredResult, userId as string | null)).resolves.toBeNull();
    expect(store.size).toBe(0);
    const waiting = jest.fn();
    whenPhotoRecovered('u1', animal, waiting)();
    expect(waiting).not.toHaveBeenCalled();
  });

  it('résultat d’un autre plugin : la note reste', async () => {
    await rememberPhoto('u1', animal);
    await expect(recoverPhoto({ ...restored, pluginId: 'Share' }, 'u1')).resolves.toBeNull();
    expect(store.size).toBe(1);
  });

  it.each(['pas du JSON', '{}', '{"userId":"u1","at":1,"target":{"kind":"animal"}}'])('note illisible (%s) : ignorée', async (raw) => {
    store.set('captivia.photo.pending', raw);
    await expect(recoverPhoto(restored, 'u1')).resolves.toBeNull();
  });
});

describe('usePhotoPicker', () => {
  const onFile = jest.fn();
  const mount = (initialProps?: PhotoTarget) =>
    renderHook((target: PhotoTarget | undefined) => usePhotoPicker({ onFile, target }), { initialProps });
  beforeEach(() => onFile.mockReset());

  it('note la destination avant d’ouvrir l’appareil photo et l’efface au retour', async () => {
    mockGetPhoto.mockImplementation(async () => {
      steps.push('photo');
      return { webPath: 'https://localhost/x.jpg' };
    });
    const { result } = mount(animal);
    await act(() => result.current.open());
    expect(steps).toEqual(['note', 'photo', 'efface']);
    expect(onFile).toHaveBeenCalledWith(photo, undefined);
  });

  it('écran prêt après la reprise : la photo n’est remise qu’à ce moment', async () => {
    await rememberPhoto('u1', animal);
    const { rerender } = mount();
    await act(async () => void (await recoverPhoto(restored, 'u1')));
    expect(onFile).not.toHaveBeenCalled();
    rerender(animal);
    await waitFor(() => expect(onFile).toHaveBeenCalledWith(photo, undefined));
  });

  it('écran déjà ouvert : la photo arrive dès la reprise', async () => {
    mount({ kind: 'post' });
    await rememberPhoto('u1', { kind: 'post' });
    await act(async () => void (await recoverPhoto(restored, 'u1')));
    expect(onFile).toHaveBeenCalledTimes(1);
  });
});
