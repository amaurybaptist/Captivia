import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

jest.mock('next-intl', () => ({
  useLocale: () => 'fr',
  useTranslations: (ns?: string) => (key: string, values?: Record<string, unknown>) => `${ns ? `${ns}.` : ''}${key}${values ? ` ${JSON.stringify(values)}` : ''}`,
}));
jest.mock('@/i18n/navigation', () => ({ Link: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, token: 'token' }) }));
jest.mock('@/lib/api', () => {
  const actual = jest.requireActual('@/lib/api');
  return { ...actual, api: { ...actual.api, previewCarnetImport: jest.fn(), importCarnet: jest.fn(), getSpecies: jest.fn() } };
});

import { api, ApiError } from '@/lib/api';
import { MAX_CARNET_FILE_BYTES, readCarnetFile } from '@/lib/carnet-import';
import AddAnimalFlow from '../[locale]/(app)/mes-animaux/_components/AddAnimalFlow';

const mockApi = api as jest.Mocked<typeof api>;
const PHOTO = 'data:image/jpeg;base64,AAAA';
const none = { kept: 0, skipped: 0 };
const SECTIONS = {
  healthRecords: none,
  measurements: { kept: 3, skipped: 1 },
  vaccinations: { kept: 1, skipped: 1 },
  medications: none,
  vetAppointments: none,
  breedingRecords: none,
  routines: none,
  environmentReadings: none,
  actionLogs: none,
};
const carnet = { format: 'captivia-carnet', version: 1, animal: { name: 'Rango', speciesId: 7, photos: [PHOTO, PHOTO], routines: [1], history: [1] }, sections: {} };
/** `Blob.text()` manque à jsdom. */
const file = (content: string) =>
  Object.assign(new File([content], 'carnet.json', { type: 'application/json' }), { text: async () => content });

function openImport() {
  const onCreated = jest.fn();
  const onClose = jest.fn();
  render(<AddAnimalFlow token="token" isGuest={false} onCreated={onCreated} onClose={onClose} />);
  fireEvent.click(screen.getByRole('button', { name: 'animals.import.link' }));
  const choose = (content: string) => fireEvent.change(screen.getByTestId('carnet-file'), { target: { files: [file(content)] } });
  return { onCreated, onClose, choose };
}

describe('reprendre un carnet exporté', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockApi.previewCarnetImport.mockResolvedValue({ animal: { name: 'Rango', speciesId: 7 }, sections: SECTIONS });
    mockApi.getSpecies.mockResolvedValue({ scientificName: 'Eublepharis macularius' } as never);
    mockApi.importCarnet.mockResolvedValue({ animal: { id: 'n1' } } as never);
  });
  afterEach(() => jest.restoreAllMocks());

  it('montre ce que contient le fichier, et ne crée rien avant la confirmation', async () => {
    const { onCreated, onClose, choose } = openImport();
    expect(screen.getByRole('heading', { name: 'animals.import.title' })).toHaveFocus();
    choose(JSON.stringify(carnet));

    expect(await screen.findByRole('heading', { name: 'Rango' })).toHaveFocus();
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'animals.remove.counts.vaccinations {"count":1}',
      'animals.remove.counts.measurements {"count":3}',
    ]);
    expect(screen.getByText('animals.import.skipped {"count":2}')).toBeInTheDocument();
    expect(mockApi.importCarnet).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'animals.import.confirm {"name":"Rango"}' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith('Rango'));
    expect(onClose).toHaveBeenCalled();
    // Une seule photo, sans les listes répétées.
    expect(mockApi.importCarnet).toHaveBeenCalledWith(
      { format: 'captivia-carnet', version: 1, animal: { name: 'Rango', speciesId: 7, photos: [PHOTO] }, sections: {} },
      'token',
    );
  });

  it('un fichier qui n’est pas un carnet est refusé sans appel à l’API', async () => {
    const { choose } = openImport();
    choose('<html>');
    expect(await screen.findByRole('alert')).toHaveTextContent('animals.import.errors.format');
    expect(mockApi.previewCarnetImport).not.toHaveBeenCalled();
  });

  it('limite de la formule : l’explication à la place d’une erreur, et l’aperçu reste', async () => {
    mockApi.importCarnet.mockRejectedValue(new ApiError(403, 'x', 'ANIMAL_LIMIT'));
    const { onCreated, choose } = openImport();
    choose(JSON.stringify(carnet));
    const add = await screen.findByRole('button', { name: /import\.confirm/ });
    fireEvent.click(add);
    expect(await screen.findByText('guest.lockedTitle')).toBeInTheDocument();
    expect(add).toBeDisabled();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('revenir en arrière rend le choix de l’espèce', () => {
    openImport();
    fireEvent.click(screen.getByRole('button', { name: 'common.previous' }));
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });
});

describe('readCarnetFile', () => {
  it('écarte une photo trop lourde ou absente du fichier, et le dit', async () => {
    const heavy = { ...carnet, animal: { ...carnet.animal, photos: [`data:image/jpeg;base64,${'A'.repeat(3 * 1024 * 1024)}`] } };
    const light = await readCarnetFile(file(JSON.stringify(heavy)));
    expect(light).toMatchObject({ photoLeftOut: true, carnet: { animal: { photos: [] } } });
    const remote = { ...carnet, animal: { ...carnet.animal, photos: ['https://example.test/a.jpg'] } };
    expect(await readCarnetFile(file(JSON.stringify(remote)))).toMatchObject({ photoLeftOut: true, carnet: { animal: { photos: [] } } });
  });

  it('refuse un fichier démesuré sans le lire', async () => {
    const huge = { size: MAX_CARNET_FILE_BYTES + 1, text: jest.fn() } as unknown as Blob;
    await expect(readCarnetFile(huge)).rejects.toMatchObject({ reason: 'tooLarge' });
    expect(huge.text).not.toHaveBeenCalled();
  });
});
