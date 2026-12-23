import { act, fireEvent, render, screen } from '@testing-library/react';
import type { Animal } from '@/lib/api';

const exportCarnet = jest.fn();
jest.mock('@/lib/api', () => ({ api: { exportCarnet: (...args: unknown[]) => exportCarnet(...args) } }));
jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
const saveOrShareFile = jest.fn();
jest.mock('@/lib/save-file', () => ({ ...jest.requireActual('@/lib/save-file'), saveOrShareFile: (...args: unknown[]) => saveOrShareFile(...args) }));

import CarnetExportSection from '../[locale]/(app)/mes-animaux/[id]/_components/CarnetExportSection';

const animal: Animal = { id: 'a1', name: 'Pistache', speciesId: 1 };
const file = new Blob(['{}'], { type: 'application/json' });
const notify = jest.fn();
const exportData = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'animals.carnet.export' })));

/** Le message dit ce qui s'est passé : téléchargé sur le site, partagé dans l'app, rien si la feuille est refermée. */
describe('données du carnet', () => {
  beforeEach(() => {
    exportCarnet.mockReset().mockResolvedValue(file);
    saveOrShareFile.mockReset().mockResolvedValue('downloaded');
    notify.mockClear();
    render(<CarnetExportSection animal={animal} token="tok" notify={notify} />);
  });

  it.each([
    ['downloaded', 'animals.carnet.exportSuccess'],
    ['shared', 'files.ready'],
  ])('%s : le fichier est remis et le résultat annoncé', async (outcome, message) => {
    saveOrShareFile.mockResolvedValue(outcome);
    await exportData();
    expect(saveOrShareFile).toHaveBeenCalledWith(file, expect.stringMatching(/^carnet-pistache-\d{4}-\d\d-\d\d\.json$/));
    expect(notify).toHaveBeenCalledWith(message, 'success');
  });

  it('feuille refermée : silence ; échec : dit', async () => {
    saveOrShareFile.mockResolvedValueOnce('cancelled');
    await exportData();
    expect(notify).not.toHaveBeenCalled();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    saveOrShareFile.mockRejectedValueOnce(new Error('disk full'));
    await exportData();
    expect(notify).toHaveBeenCalledWith('animals.carnet.exportError', 'error');
    (console.error as jest.Mock).mockRestore();
  });
});
