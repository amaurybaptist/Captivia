import { act, fireEvent, render, screen } from '@testing-library/react';
import type { Animal } from '@/lib/api';

const exportCarnet = jest.fn();
const getCarnetExport = jest.fn();
jest.mock('@/lib/api', () => ({
  api: {
    exportCarnet: (...args: unknown[]) => exportCarnet(...args),
    getCarnetExport: (...args: unknown[]) => getCarnetExport(...args),
  },
}));
jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
jest.mock('@/lib/platform', () => ({ ...jest.requireActual('@/lib/platform'), isNative: () => true }));
const writeFile = jest.fn<Promise<{ uri: string }>, unknown[]>(() => Promise.resolve({ uri: 'file:///cache/carnet.json' }));
const share = jest.fn<Promise<object>, unknown[]>(() => Promise.resolve({}));
jest.mock('@capacitor/filesystem', () => ({ Filesystem: { writeFile: (...a: unknown[]) => writeFile(...a) }, Directory: { Cache: 'CACHE' }, Encoding: { UTF8: 'utf8' } }));
jest.mock('@capacitor/share', () => ({ Share: { share: (...a: unknown[]) => share(...a) } }));

import CarnetExportSection from '../[locale]/(app)/mes-animaux/[id]/_components/CarnetExportSection';

const animal: Animal = { id: 'a1', name: 'Pistache', speciesId: 1 };
const notify = jest.fn();
const exportData = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'animals.carnet.export' })));

/** Dans l'app, un lien `download` est sans effet : le fichier passe par la feuille de partage. */
describe('données du carnet dans l’app native', () => {
  beforeEach(() => {
    getCarnetExport.mockResolvedValue({ animal, sections: {} });
    notify.mockClear();
    render(<CarnetExportSection animal={animal} token="tok" notify={notify} />);
  });

  it('le fichier est écrit puis partagé, sans prétendre à un téléchargement', async () => {
    await exportData();
    const [file] = writeFile.mock.calls[0] as unknown as [{ path: string; data: string }];
    expect(file.path).toMatch(/^carnet-pistache-\d{4}-\d\d-\d\d\.json$/);
    expect(JSON.parse(file.data)).toEqual({ animal, sections: {} });
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ files: ['file:///cache/carnet.json'] }));
    expect(exportCarnet).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it('feuille fermée : silence ; écriture impossible : l’échec est dit', async () => {
    share.mockRejectedValueOnce(new Error('Share canceled'));
    await exportData();
    expect(notify).not.toHaveBeenCalled();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    writeFile.mockRejectedValueOnce(new Error('disk full'));
    await exportData();
    expect(notify).toHaveBeenCalledWith('animals.carnet.exportError', 'error');
  });
});
