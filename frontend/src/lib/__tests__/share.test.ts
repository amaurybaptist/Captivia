import { TextEncoder } from 'node:util';
import QRCode from 'qrcode';

// jsdom ne fournit pas TextEncoder, dont la bibliothèque de QR code a besoin (tous les navigateurs l'ont).
Object.assign(globalThis, { TextEncoder });

const isNative = jest.fn(() => false);
jest.mock('../platform', () => ({ isNative: () => isNative() }));
const nativeShare = jest.fn();
jest.mock('@capacitor/share', () => ({ Share: { share: (...args: unknown[]) => nativeShare(...args) } }));
const writeFile = jest.fn();
jest.mock('@capacitor/filesystem', () => ({
  Filesystem: { writeFile: (...args: unknown[]) => writeFile(...args) },
  Directory: { Cache: 'CACHE' },
}));

import { copyText, qrFileName, qrMatrix, saveQrPng, shareLink } from '../share';

const link = { title: 'Moka', text: 'Voici Moka', url: 'https://app.example.test/animal-public/abc' };

function setNavigator(name: 'share' | 'clipboard', value: unknown) {
  Object.defineProperty(navigator, name, { value, configurable: true, writable: true });
}

describe('share', () => {
  beforeEach(() => {
    isNative.mockReturnValue(false);
    nativeShare.mockReset().mockResolvedValue({});
    writeFile.mockReset().mockResolvedValue({ uri: 'file:///cache/qr-moka.png' });
    setNavigator('share', undefined);
    setNavigator('clipboard', { writeText: jest.fn().mockResolvedValue(undefined) });
  });

  it('web sans partage système : le lien est copié', async () => {
    await expect(shareLink(link)).resolves.toBe('copied');
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(link.url);
  });

  it('web : feuille de partage du navigateur ; la fermer n’est pas une erreur', async () => {
    const share = jest.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }));
    setNavigator('share', share);
    await expect(shareLink(link)).resolves.toBe('shared');
    await expect(shareLink(link)).resolves.toBe('cancelled');
    expect(share).toHaveBeenCalledWith(link);
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
  });

  it('app : feuille de partage native', async () => {
    isNative.mockReturnValue(true);
    await expect(shareLink(link)).resolves.toBe('shared');
    expect(nativeShare).toHaveBeenCalledWith({ ...link, dialogTitle: 'Moka' });
    nativeShare.mockRejectedValueOnce(new Error('Share canceled'));
    await expect(shareLink(link)).resolves.toBe('cancelled');
    nativeShare.mockRejectedValueOnce(new Error('boom'));
    await expect(shareLink(link)).resolves.toBe('failed');
  });

  it('copie refusée par le navigateur : échec annoncé, jamais un faux « copié »', async () => {
    setNavigator('clipboard', { writeText: jest.fn().mockRejectedValue(new Error('NotAllowed')) });
    document.execCommand = jest.fn(() => false);
    await expect(copyText('x')).resolves.toBe(false);
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('app : le QR code part en fichier PNG', async () => {
    isNative.mockReturnValue(true);
    const toDataURL = jest.spyOn(QRCode, 'toDataURL').mockImplementation((() => Promise.resolve('data:image/png;base64,QUJD')) as never);
    await expect(saveQrPng({ url: link.url, fileName: 'qr-moka.png', title: 'Moka' })).resolves.toBe('shared');
    expect(toDataURL).toHaveBeenCalledWith(link.url, expect.objectContaining({ width: 1024, margin: 4 }));
    expect(writeFile).toHaveBeenCalledWith({ path: 'qr-moka.png', data: 'QUJD', directory: 'CACHE' });
    expect(nativeShare).toHaveBeenCalledWith(expect.objectContaining({ files: ['file:///cache/qr-moka.png'] }));
    toDataURL.mockRestore();
  });

  it('qrMatrix : le tracé reproduit chaque module noir du QR code', async () => {
    const { size, path } = await qrMatrix(link.url);
    const drawn = new Uint8Array(size * size);
    for (const [, x, y, w] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
      for (let i = 0; i < Number(w); i++) drawn[Number(y) * size + Number(x) + i] = 1;
    }
    const expected = QRCode.create(link.url, { errorCorrectionLevel: 'M' }).modules;
    expect(size).toBe(expected.size);
    expect(Array.from(drawn)).toEqual(Array.from(expected.data, (v) => (v ? 1 : 0)));
  });

  it('qrFileName : nom de fichier sûr', () => {
    expect(qrFileName('Rängo le Gecko')).toBe('qr-rango-le-gecko.png');
    expect(qrFileName('../..')).toBe('qr-animal.png');
  });
});
