import { REVOKE_DELAY_MS, fileSlug, isShareCancelled, saveOrShareFile } from '../save-file';

const calls: string[] = [];
const rmdir = jest.fn();
const writeFile = jest.fn();
const share = jest.fn();
jest.mock('@capacitor/filesystem', () => ({
  Filesystem: { rmdir: (o: unknown) => rmdir(o), writeFile: (o: unknown) => writeFile(o) },
  Directory: { Cache: 'CACHE' },
}));
jest.mock('@capacitor/share', () => ({ Share: { share: (o: unknown) => share(o) } }));
let mockNative = true;
jest.mock('../platform', () => ({ ...jest.requireActual('../platform'), isNative: () => mockNative }));

describe('saveOrShareFile', () => {
  beforeEach(() => {
    calls.length = 0;
    mockNative = true;
    rmdir.mockReset().mockImplementation(async () => void calls.push('rmdir'));
    writeFile.mockReset().mockImplementation(async () => {
      calls.push('writeFile');
      return { uri: 'file:///cache/partage/a.json' };
    });
    share.mockReset().mockImplementation(async () => {
      calls.push('share');
      return {};
    });
  });

  it('app : vide le dossier de partage, écrit en base64 dans le cache, puis partage', async () => {
    await expect(saveOrShareFile(new Blob(['été']), 'a.json', 'Titre')).resolves.toBe('shared');
    expect(calls).toEqual(['rmdir', 'writeFile', 'share']);
    expect(writeFile).toHaveBeenCalledWith({
      path: 'partage/a.json',
      data: Buffer.from('été').toString('base64'),
      directory: 'CACHE',
      recursive: true,
    });
    expect(share).toHaveBeenCalledWith({ title: 'Titre', dialogTitle: 'Titre', files: ['file:///cache/partage/a.json'] });
  });

  it('app : premier partage, le dossier n’existe pas encore', async () => {
    rmdir.mockRejectedValue(new Error('does not exist'));
    await expect(saveOrShareFile(new Blob(['x']), 'a.json')).resolves.toBe('shared');
  });

  it('app : feuille refermée → cancelled ; échec réel → erreur', async () => {
    share.mockRejectedValueOnce(new Error('Share canceled'));
    await expect(saveOrShareFile(new Blob(['x']), 'a.json')).resolves.toBe('cancelled');
    writeFile.mockRejectedValueOnce(new Error('disk full'));
    await expect(saveOrShareFile(new Blob(['x']), 'a.json')).rejects.toThrow('disk full');
  });

  it('app : un second appui pendant un partage est ignoré, le fichier du premier reste en place', async () => {
    let close = () => undefined as void;
    share.mockImplementationOnce(() => new Promise<void>((resolve) => (close = resolve)));
    const first = saveOrShareFile(new Blob(['x']), 'a.json');
    await expect(saveOrShareFile(new Blob(['y']), 'b.json')).resolves.toBe('cancelled');
    while (share.mock.calls.length === 0) await new Promise((resolve) => setTimeout(resolve, 5));
    close();
    await expect(first).resolves.toBe('shared');
    expect(rmdir).toHaveBeenCalledTimes(1);
    await expect(saveOrShareFile(new Blob(['y']), 'b.json')).resolves.toBe('shared');
  });

  it('site : télécharge, et ne libère l’URL que bien après le clic', async () => {
    jest.useFakeTimers();
    mockNative = false;
    const { createObjectURL, revokeObjectURL } = URL;
    URL.createObjectURL = jest.fn(() => 'blob:x');
    URL.revokeObjectURL = jest.fn();
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      calls.push(`${this.download} ${this.href}`);
    });
    await expect(saveOrShareFile(new Blob(['x']), 'a.json')).resolves.toBe('downloaded');
    expect(calls).toEqual(['a.json blob:x']);
    jest.advanceTimersByTime(REVOKE_DELAY_MS - 1);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
    expect(writeFile).not.toHaveBeenCalled();
    click.mockRestore();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    jest.useRealTimers();
  });
});

it('isShareCancelled : fermeture de la feuille de partage ≠ erreur', () => {
  expect(isShareCancelled(new Error('Share canceled'))).toBe(true);
  expect(isShareCancelled(new DOMException('fermé', 'AbortError'))).toBe(true);
  expect(isShareCancelled(new Error('Write failed'))).toBe(false);
});

it('fileSlug : sans accent ni séparateur de chemin', () => {
  expect(fileSlug('Rängo le Gecko !', 'x')).toBe('rango-le-gecko');
  expect(fileSlug('../..', 'x')).toBe('x');
});
