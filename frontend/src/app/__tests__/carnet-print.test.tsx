import { cleanup, render, screen, fireEvent, waitFor, within } from '@testing-library/react';

const getCarnetExport = jest.fn();
const getSpecies = jest.fn();
jest.mock('@/lib/api', () => ({
  api: {
    getCarnetExport: (...args: unknown[]) => getCarnetExport(...args),
    getSpecies: (...args: unknown[]) => getSpecies(...args),
  },
}));

const push = jest.fn();
jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  useRouter: () => ({ push, replace: jest.fn() }),
  Link: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

let mockAuth: { user: { id: string } | null; token: string | null; isLoading: boolean } = {
  user: { id: 'u1' },
  token: 'tok',
  isLoading: false,
};
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => mockAuth }));

jest.mock('next/navigation', () => ({ useParams: () => ({ id: 'animal-1' }) }));

let mockNative = false;
jest.mock('@/lib/platform', () => ({
  ...jest.requireActual('@/lib/platform'),
  isNative: () => mockNative,
}));
const saveOrShareFile = jest.fn();
jest.mock('@/lib/save-file', () => ({
  ...jest.requireActual('@/lib/save-file'),
  saveOrShareFile: (...args: unknown[]) => saveOrShareFile(...args),
}));

import CarnetPrintPage from '../[locale]/(app)/mes-animaux/[id]/carnet/page';

const FUTURE = '2099-01-01T00:00:00.000Z';

const carnet = {
  exportedAt: '2026-10-02T09:30:00.000Z',
  animal: {
    id: 'animal-1',
    name: 'Rango',
    speciesId: 4242,
    sex: 'male',
    birthDate: '2021-03-14T00:00:00.000Z',
    groupName: 'Terrarium nord',
    identificationNumber: '250268500123456',
    identificationType: 'microchip',
    sterilized: true,
    allergies: 'Métronidazole',
    distinctiveMarks: 'Queue régénérée',
    photos: ['data:image/png;base64,xx'],
  },
  sections: {
    healthRecords: [
      { id: 'h1', type: 'surgery', title: 'Ablation de kyste', date: '2025-05-02T00:00:00.000Z', notes: 'RAS' },
      { id: 'h2', type: 'medical_history', title: 'Parasites internes', date: '2026-01-10T00:00:00.000Z', notes: null },
    ],
    measurements: [
      { id: 'm1', weightKg: 1.2, heightCm: null, measuredAt: '2026-02-01T00:00:00.000Z', notes: null },
      { id: 'm2', weightKg: 1.45, heightCm: 30, measuredAt: '2026-06-01T00:00:00.000Z', notes: 'Après repas' },
    ],
    vaccinations: [
      {
        id: 'v1',
        name: 'Rage',
        date: '2025-04-01T00:00:00.000Z',
        nextDueDate: '2026-04-01T00:00:00.000Z',
        batchNumber: 'LOT-889',
        vetName: 'Dr Martin',
        notes: null,
      },
      { id: 'v2', name: 'rage', date: '2026-03-28T00:00:00.000Z', nextDueDate: '2027-03-28T00:00:00.000Z', batchNumber: null, vetName: null, notes: null },
    ],
    medications: [
      { id: 'd1', name: 'Metacam', dose: '0.2', unit: 'ml', frequency: 'daily', startDate: '2026-09-20T00:00:00.000Z', endDate: FUTURE, active: true },
      { id: 'd2', name: 'Antibiotique ancien', dose: '5', unit: 'mg', frequency: 'weekly', startDate: '2024-01-01T00:00:00.000Z', endDate: '2024-01-15T00:00:00.000Z', active: true },
      { id: 'd3', name: 'Traitement arrêté', dose: '1', unit: 'ml', frequency: 'daily', startDate: '2026-01-01T00:00:00.000Z', endDate: null, active: false },
      { id: 'd4', name: 'Vitamines', dose: '2', unit: 'gouttes', frequency: 'every_x_hours', intervalHours: 8, startDate: '2026-09-01T00:00:00.000Z', endDate: null, active: true },
    ],
    vetAppointments: [
      { id: 'a1', vetName: 'Dr Martin', reason: 'Contrôle annuel', date: '2026-11-05T10:00:00.000Z', location: 'Clinique des Lilas', status: 'scheduled', reminderDays: [7, 1] },
      { id: 'a2', vetName: 'dr martin', reason: null, date: '2025-04-01T10:00:00.000Z', location: null, status: 'done', reminderDays: [], notes: 'Œil sain.' },
      { id: 'a3', vetName: 'Dr Dupont', reason: null, date: '2025-08-01T10:00:00.000Z', location: null, status: 'cancelled', reminderDays: [] },
    ],
  },
};

describe('carnet imprimable', () => {
  beforeEach(() => {
    getCarnetExport.mockReset();
    getSpecies.mockReset();
    push.mockReset();
    getCarnetExport.mockResolvedValue(carnet);
    getSpecies.mockResolvedValue({ scientificName: 'Pogona vitticeps', vernacularName: 'Agame barbu' });
    mockAuth = { user: { id: 'u1' }, token: 'tok', isLoading: false };
  });

  it('charge le carnet puis affiche identité, vaccins, traitements, santé, poids, RDV et contacts', async () => {
    render(<CarnetPrintPage />);

    expect(screen.getByRole('status')).toHaveTextContent('carnetPrint.loading');
    await screen.findByRole('heading', { level: 1, name: 'carnetPrint.title' });
    expect(getCarnetExport).toHaveBeenCalledWith('animal-1', 'tok');

    // Identité
    expect(screen.getByText('Rango')).toBeInTheDocument();
    expect(screen.getByText('animals.male')).toBeInTheDocument();
    expect(screen.getByText('250268500123456')).toBeInTheDocument();
    expect(screen.getByText('Terrarium nord')).toBeInTheDocument();
    await screen.findByText(/Agame barbu/);
    expect(screen.getByText('(Pogona vitticeps)')).toBeInTheDocument();

    // Allergies : annoncées avant l'identité (CARNET-19)
    const allergies = screen.getByText('Métronidazole');
    const identity = screen.getByRole('heading', { name: 'carnetPrint.identity' });
    expect(allergies.compareDocumentPosition(identity) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('animals.identity.types.microchip')).toBeInTheDocument();
    expect(screen.getByText('Queue régénérée')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'today.photoAlt' })).toBeInTheDocument();

    // En-tête Captivia + mention légale
    expect(screen.getByText('Captivia')).toBeInTheDocument();
    expect(screen.getByText('carnetPrint.disclaimer')).toBeInTheDocument();
    expect(screen.getByText('carnetPrint.editedOn')).toBeInTheDocument();

    // Vaccins
    const vaccines = screen.getByRole('heading', { name: 'animals.vaccinations.title' }).closest('section')!;
    expect(within(vaccines).getByText('Rage')).toBeInTheDocument();
    expect(within(vaccines).getByText('LOT-889')).toBeInTheDocument();
    // CARNET-04 : l'injection refaite porte seule une échéance.
    expect(within(vaccines).getByText('28 mars 2027')).toBeInTheDocument();
    expect(within(vaccines).queryByText('1 avr. 2026')).not.toBeInTheDocument();

    // Traitements : ceux en cours, puis tout l’historique des traitements commencés.
    const treatments = screen.getByRole('heading', { name: 'carnetPrint.currentTreatments' }).closest('section')!;
    expect(within(treatments).getByText('Metacam')).toBeInTheDocument();
    expect(within(treatments).getByText('Vitamines')).toBeInTheDocument();
    expect(within(treatments).getByText('0.2 ml')).toBeInTheDocument();
    expect(within(treatments).getByRole('heading', { name: 'carnetPrint.pastTreatments' })).toBeInTheDocument();
    expect(within(within(treatments).getAllByRole('table')[1]).getByText('Antibiotique ancien')).toBeInTheDocument();
    expect(within(within(treatments).getAllByRole('table')[1]).getByText('Traitement arrêté')).toBeInTheDocument();

    // Historique de santé
    const health = screen.getByRole('heading', { name: 'carnetPrint.healthHistory' }).closest('section')!;
    expect(within(health).getByText('Ablation de kyste')).toBeInTheDocument();
    expect(within(health).getByText('animals.healthRecordTypes.surgery')).toBeInTheDocument();

    // Poids : le plus récent d'abord
    const weights = screen.getByRole('heading', { name: 'animals.measurements.title' }).closest('section')!;
    const rows = within(weights).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getByText(/^1,45\skg$/)).toBeInTheDocument();
    expect(within(rows[2]).getByText(/^1,2\skg$/)).toBeInTheDocument();

    // RDV
    const appointments = screen.getByRole('heading', { name: 'animals.vetAppointments.title' }).closest('section')!;
    expect(within(appointments).getByText('Contrôle annuel')).toBeInTheDocument();
    expect(within(appointments).getByText('animals.vetAppointments.statusDone')).toBeInTheDocument();
    expect(within(appointments).getByText('animals.vetAppointments.statusCancelled')).toBeInTheDocument();
    expect(within(appointments).getByText('Œil sain.')).toBeInTheDocument();

    // Contacts : vétérinaires dédoublonnés sans tenir compte de la casse
    const contacts = screen.getByRole('heading', { name: 'carnetPrint.contacts' }).closest('section')!;
    expect(within(contacts).getAllByRole('listitem')).toHaveLength(2);
    expect(within(contacts).getByText(/Clinique des Lilas/)).toBeInTheDocument();
  });

  it('notes et parents imprimés ; un traitement pas encore commencé le dit', async () => {
    getCarnetExport.mockResolvedValue({
      ...carnet,
      animal: { ...carnet.animal, notes: 'Mord quand on touche ses pattes', father: { id: 'p', name: 'Rex' }, mother: { id: 'm', name: 'Luna' } },
      sections: { ...carnet.sections, medications: [{ ...carnet.sections.medications[0], startDate: '2098-01-01T00:00:00.000Z' }] },
    });
    render(<CarnetPrintPage />);
    expect(await screen.findByText('Mord quand on touche ses pattes')).toBeInTheDocument();
    expect(screen.getByText('Rex')).toBeInTheDocument();
    expect(screen.getByText('Luna')).toBeInTheDocument();
    expect(screen.getByText(/animals.medications.states.upcoming/)).toBeInTheDocument();
  });

  it('animal archivé : ni traitement en cours, ni rendez-vous à venir, ni prochain rappel', async () => {
    getCarnetExport.mockResolvedValue({ ...carnet, animal: { ...carnet.animal, archivedAt: '2026-10-01T00:00:00.000Z', archiveReason: 'deceased' } });
    render(<CarnetPrintPage />);
    expect(await screen.findByText('Antibiotique ancien')).toBeInTheDocument();
    for (const gone of ['carnetPrint.currentTreatments', 'carnetPrint.pastTreatments', 'animals.vaccinations.nextDue', 'animals.vetAppointments.statusScheduled', 'animals.vetAppointments.statusToConfirm']) {
      expect(screen.queryAllByText(gone)).toHaveLength(0);
    }
  });

  it('un traitement arrêté avant d’avoir commencé n’a pas été donné ; une fin prévue après l’archivage non plus', async () => {
    const never = { ...carnet.sections.medications[0], id: 'd9', name: 'Jamais commencé', startDate: '2098-01-01T00:00:00.000Z', endDate: null, active: false };
    getCarnetExport.mockResolvedValue({ ...carnet, sections: { ...carnet.sections, medications: [...carnet.sections.medications, never] } });
    const { unmount } = render(<CarnetPrintPage />);
    expect(await screen.findByText('Metacam')).toBeInTheDocument();
    expect(screen.queryByText('Jamais commencé')).not.toBeInTheDocument();
    unmount();

    const planned = { ...carnet.sections.medications[0], endDate: '2026-12-31T00:00:00.000Z' };
    getCarnetExport.mockResolvedValue({
      ...carnet,
      animal: { ...carnet.animal, archivedAt: '2026-10-01T09:00:00.000Z', archiveReason: 'deceased' },
      sections: { ...carnet.sections, medications: [planned, never] },
    });
    render(<CarnetPrintPage />);
    const row = (await screen.findByText('Metacam')).closest('tr')!;
    expect(row).not.toHaveTextContent(/31/);
    expect(screen.queryByText('Jamais commencé')).not.toBeInTheDocument();
    cleanup();

    getCarnetExport.mockResolvedValue({
      ...carnet,
      animal: { ...carnet.animal, archivedAt: '2026-10-01T09:00:00.000Z', archiveReason: 'deceased' },
      sections: { ...carnet.sections, medications: [{ ...planned, startDate: '2026-11-15T00:00:00.000Z' }] },
    });
    render(<CarnetPrintPage />);
    expect((await screen.findByText('Metacam')).closest('tr')).toHaveTextContent('animals.medications.states.notStarted');
  });

  it('CARNET-09 : colonne entièrement vide absente ; sur téléphone chaque valeur garde son intitulé', async () => {
    render(<CarnetPrintPage />);
    const health = (await screen.findByRole('heading', { name: 'carnetPrint.healthHistory' })).closest('section')!;
    expect(within(health).getByText('RAS')).toHaveClass('carnet-notes');
    expect(within(health).getByText('RAS').closest('td')).toHaveAttribute('data-label', 'animals.vaccinations.notes');
    const vaccines = screen.getByRole('heading', { name: 'animals.vaccinations.title' }).closest('section')!;
    expect(within(vaccines).queryByRole('columnheader', { name: 'animals.vaccinations.notes' })).not.toBeInTheDocument();
    const css = document.querySelector('style')?.textContent ?? '';
    expect(css).toContain('@media screen and (max-width:639px)');
    expect(css).toContain('attr(data-label)');
  });

  it('CARNET-09 : dans un navigateur qui sait partager un fichier, le carnet part sans passer par l’impression', async () => {
    const share = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { canShare: () => true, share });
    render(<CarnetPrintPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'carnetPrint.share' }));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    const { files } = share.mock.calls[0][0] as { files: File[] };
    expect(files[0].type).toBe('text/html');
    expect(files[0].name).toMatch(/^carnet-rango-/);
    expect(screen.getByRole('button', { name: 'carnetPrint.print' })).toBeInTheDocument();
    Object.assign(navigator, { canShare: undefined, share: undefined });
  });

  it('erreur passagère : le carnet se recharge sans quitter la page', async () => {
    getCarnetExport.mockReset().mockRejectedValueOnce(Object.assign(new Error('x'), { status: 500 })).mockResolvedValue(carnet);
    render(<CarnetPrintPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'common.retry' }));
    expect(await screen.findByText('Rango')).toBeInTheDocument();
  });

  it('imprime via window.print() et propose un retour vers la fiche animal', async () => {
    const print = jest.spyOn(window, 'print').mockImplementation(() => {});
    render(<CarnetPrintPage />);

    const button = await screen.findByRole('button', { name: 'carnetPrint.print' });
    fireEvent.click(button);
    expect(print).toHaveBeenCalledTimes(1);

    expect(screen.getByRole('link', { name: /carnetPrint\.back/ })).toHaveAttribute('href', '/mes-animaux/animal-1');
    // Les commandes ne sont pas imprimées ; la feuille A4 masque l'en-tête et le pied du site.
    expect(button.closest('.carnet-noprint')).not.toBeNull();
    const css = document.querySelector('style')?.textContent ?? '';
    expect(css).toContain('size:A4');
    expect(css).toContain('@media print');
    print.mockRestore();
  });

  describe('app native (revue frontend, constat 8)', () => {
    beforeEach(() => {
      mockNative = true;
      saveOrShareFile.mockReset().mockResolvedValue('shared');
    });
    afterEach(() => {
      mockNative = false;
    });

    it('remplace « Imprimer » par « Partager le carnet » : fichier HTML autonome partagé', async () => {
      const print = jest.spyOn(window, 'print').mockImplementation(() => {});
      render(<CarnetPrintPage />);

      const button = await screen.findByRole('button', { name: 'carnetPrint.share' });
      expect(screen.queryByRole('button', { name: 'carnetPrint.print' })).not.toBeInTheDocument();
      expect(screen.getByText('carnetPrint.shareHint')).toBeInTheDocument();
      fireEvent.click(button);

      await waitFor(() => expect(saveOrShareFile).toHaveBeenCalledTimes(1));
      const [blob, fileName, title] = saveOrShareFile.mock.calls[0] as [Blob, string, string];
      const html = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsText(blob);
      });
      expect(fileName).toMatch(/^carnet-rango-\d{4}-\d{2}-\d{2}\.html$/);
      expect(title).toBe('carnetPrint.title - Rango');
      expect(html).toContain('<!doctype html>');
      expect(html).toContain('size:A4');
      expect(html).toContain('250268500123456');
      expect(print).not.toHaveBeenCalled();
      print.mockRestore();
    });

    it('échec du partage : message d’erreur ; fermeture de la feuille : silencieux', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      saveOrShareFile.mockResolvedValueOnce('cancelled');
      render(<CarnetPrintPage />);
      const button = await screen.findByRole('button', { name: 'carnetPrint.share' });

      fireEvent.click(button);
      await waitFor(() => expect(button).not.toBeDisabled());
      expect(screen.queryByText('carnetPrint.shareError')).not.toBeInTheDocument();

      saveOrShareFile.mockRejectedValueOnce(new Error('disk full'));
      fireEvent.click(button);
      expect(await screen.findByText('carnetPrint.shareError')).toBeInTheDocument();
      (console.error as jest.Mock).mockRestore();
    });
  });

  it('affiche des états vides lisibles sans données', async () => {
    getCarnetExport.mockResolvedValue({ exportedAt: carnet.exportedAt, animal: { id: 'a', name: 'Nala', speciesId: 1 }, sections: {} });
    getSpecies.mockRejectedValue(new Error('offline'));
    render(<CarnetPrintPage />);

    await screen.findByText('Nala');
    expect(screen.getByText('#1')).toBeInTheDocument();
    expect(screen.getByText('animals.vaccinations.noData')).toBeInTheDocument();
    expect(screen.getByText('carnetPrint.noTreatments')).toBeInTheDocument();
    expect(screen.getByText('animals.healthRecordEmpty')).toBeInTheDocument();
    expect(screen.getByText('animals.measurements.noData')).toBeInTheDocument();
    expect(screen.getByText('animals.vetAppointments.noData')).toBeInTheDocument();
    expect(screen.getByText('carnetPrint.noContacts')).toBeInTheDocument();
    expect(screen.queryByText('animals.identity.types.microchip')).not.toBeInTheDocument();
    expect(screen.queryByText('animals.identity.allergies')).not.toBeInTheDocument();
  });

  it.each([
    [403, 'animals.carnet.premiumRequired'],
    [404, 'animals.notFound'],
    [500, 'carnetPrint.loadError'],
  ])('gère l\'erreur %i', async (status, message) => {
    getCarnetExport.mockRejectedValue(Object.assign(new Error('x'), { status }));
    render(<CarnetPrintPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByRole('button', { name: 'carnetPrint.print' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /carnetPrint\.back/ })).toBeInTheDocument();
  });

  it('redirige vers la connexion sans session', async () => {
    mockAuth = { user: null, token: null, isLoading: false };
    render(<CarnetPrintPage />);

    await waitFor(() => expect(push).toHaveBeenCalledWith('/login'));
    expect(getCarnetExport).not.toHaveBeenCalled();
  });
});
