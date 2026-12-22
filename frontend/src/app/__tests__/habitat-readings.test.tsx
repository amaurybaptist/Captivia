import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/fr.json';

jest.unmock('next-intl');

const mockSession = { user: { id: 'u1' }, token: 'jeton', isLoading: false };
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => mockSession }));
jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: { getAnimal: jest.fn(), getSpecies: jest.fn() } }));
jest.mock('@/lib/habitat/readings/api', () => ({
  ...jest.requireActual('@/lib/habitat/readings/api'),
  loadReadings: jest.fn(),
  listReadings: jest.fn(),
  createReading: jest.fn(),
  updateReading: jest.fn(),
  deleteReading: jest.fn(),
}));

import { ApiError, api } from '@/lib/api';
import * as readingsApi from '@/lib/habitat/readings/api';
import type { Reading } from '@/lib/habitat/readings/api';
import HabitatReadingsCardContent from '@/components/habitat/readings/HabitatReadingsCardContent';
import ReadingsView from '../[locale]/(app)/mes-animaux/[id]/releves/ReadingsView';

const mockedApi = api as unknown as Record<'getAnimal' | 'getSpecies', jest.Mock>;
const mocked = readingsApi as unknown as Record<'loadReadings' | 'listReadings' | 'createReading' | 'updateReading' | 'deleteReading', jest.Mock>;

const reading = (id: string, daysAgo: number, values: Partial<Reading>): Reading => {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  date.setHours(9, 0, 0, 0);
  return { id, takenAt: date.toISOString(), notes: null, temperatureC: null, hotspotC: null, humidity: null, ph: null, salinity: null, ammonia: null, nitrite: null, nitrate: null, gh: null, kh: null, waterChangePercent: null, ...values };
};
const BETTA = { canonicalName: 'Combattant', scientificName: 'Betta splendens', class: '', phylum: 'Chordata', profile: { category: 'poisson' } };
const TANG = { canonicalName: 'Zebrasoma flavescens', scientificName: 'Zebrasoma flavescens (Bennett, 1828)', class: '', phylum: 'Chordata' };

function setup({ readings = [] as Reading[], species = BETTA as object | null, animal = {} as object } = {}) {
  mockedApi.getAnimal.mockResolvedValue({ id: 'a1', name: 'Nérée', speciesId: 1, ...animal });
  if (species) mockedApi.getSpecies.mockResolvedValue(species);
  else mockedApi.getSpecies.mockRejectedValue(new Error('hors ligne'));
  mocked.loadReadings.mockImplementation(async (_id, _token, onPage: (items: Reading[], first: boolean) => boolean) => onPage(readings, true));
}
const show = (node = <ReadingsView id="a1" />) =>
  render(
    <NextIntlClientProvider locale="fr" messages={messages} timeZone="Europe/Paris">
      {node}
    </NextIntlClientProvider>,
  );
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const field = (name: RegExp) => screen.findByRole('textbox', { name });

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
});

describe('page « Paramètres de vie »', () => {
  it('rappelle les dernières valeurs, compare pendant la frappe et enregistre au présent', async () => {
    setup({ readings: [reading('r1', 1, { temperatureC: 25, ph: 7 })] });
    mocked.createReading.mockResolvedValue(reading('r2', 0, { temperatureC: 27.5 }));
    show();
    const temperature = await field(/Température de l’eau/);
    expect(temperature).toHaveAccessibleDescription(/25\s°C, hier/);

    fireEvent.change(temperature, { target: { value: '27,5' } });
    expect(temperature).toHaveAccessibleDescription(/Au-dessus de la plage \(24–26\s°C\)/);
    fireEvent.click(screen.getByRole('button', { name: /^20\s%$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le relevé' }));

    await waitFor(() => expect(mocked.createReading).toHaveBeenCalledWith('a1', 'jeton', { temperatureC: 27.5, waterChangePercent: 20, id: expect.stringMatching(UUID) }));
    expect(await screen.findByText('Relevé enregistré. Hors de la plage : Température de l’eau.')).toBeInTheDocument();
    // Le formulaire repart vide, la nouvelle valeur est rappelée.
    const fresh = await field(/Température de l’eau/);
    expect(fresh).toHaveValue('');
    expect(fresh).toHaveAccessibleDescription(/27,5\s°C, aujourd’hui/);
  });

  it('un relevé vide ou illisible n’est pas envoyé, et le champ fautif prend le focus', async () => {
    setup();
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer le relevé' }));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    const ph = await field(/^pH/);
    fireEvent.change(ph, { target: { value: '71' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le relevé' }));
    expect(ph).toHaveFocus();
    expect(ph).toHaveAttribute('aria-invalid', 'true');
    expect(mocked.createReading).not.toHaveBeenCalled();
  });

  it('hors plage : la règle publiée, sa source et le vétérinaire, jamais un traitement', async () => {
    setup({ readings: [reading('r1', 0, { ammonia: 0.5 })] });
    show();
    const heading = await screen.findByRole('heading', { name: 'Ammoniac' });
    const panel = heading.closest('article, section, li, div')!.parentElement as HTMLElement;
    expect(within(panel).getByText('Au-dessus')).toBeInTheDocument();
    expect(within(panel).getByText(/changer la moitié de l’eau/)).toBeInTheDocument();
    expect(within(panel).getAllByRole('link', { name: /rspca/ })[0]).toHaveAttribute('href', expect.stringMatching(/^https:\/\//));
    expect(screen.getByText(/appelez votre vétérinaire/)).toBeInTheDocument();
  });

  it('un seul relevé : une phrase ; deux relevés : une courbe lisible au clavier et son tableau', async () => {
    setup({ readings: [reading('r2', 1, { ph: 7.4 }), reading('r1', 5, { ph: 7, kh: 4 })] });
    show();
    const chart = await screen.findByRole('slider', { name: /pH/ });
    expect(screen.queryByRole('slider', { name: /KH/ })).toBeNull();
    expect(screen.getByText('Encore un relevé sur cette période et la courbe se dessine.')).toBeInTheDocument();
    expect(chart).toHaveAttribute('aria-valuetext', expect.stringContaining('7,4'));
    fireEvent.focus(chart);
    fireEvent.keyDown(chart, { key: 'ArrowLeft' });
    expect(chart).toHaveAttribute('aria-valuetext', expect.stringMatching(/^7, .*Dans la plage/));
    fireEvent.click(screen.getByText('Voir les valeurs en tableau'));
    const table = screen.getByRole('region', { name: /pH\s: tableau/ });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
  });

  it('sans plage connue : aucune appréciation', async () => {
    setup({ species: { scientificName: 'Iguana iguana', class: 'Squamata' }, readings: [reading('r1', 0, { temperatureC: 45 })] });
    show();
    await screen.findByRole('heading', { name: /Température/ });
    for (const word of ['Au-dessus', 'En dessous', 'Dans la plage']) expect(screen.queryByText(word)).toBeNull();
    expect(screen.getByText(/Aucune plage publiée/)).toBeInTheDocument();
  });

  it('type d’habitat : choisi quand l’espèce ne l’établit pas, et retenu', async () => {
    setup({ species: TANG });
    const { unmount } = show();
    fireEvent.change(await screen.findByLabelText('Type d’habitat'), { target: { value: 'marine' } });
    expect(await field(/Densité de l’eau/)).toBeInTheDocument();
    unmount();
    show();
    expect(await field(/Densité de l’eau/)).toBeInTheDocument();
  });

  it('la suppression se rattrape', async () => {
    const kept = reading('r1', 0, { ph: 7, notes: 'Filtre rincé' });
    setup({ readings: [kept] });
    mocked.deleteReading.mockResolvedValue(undefined);
    mocked.createReading.mockResolvedValue({ ...kept, id: 'r9' });
    show();
    fireEvent.click(await screen.findByRole('button', { name: /^Supprimer le relevé/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Rétablir' }));
    await waitFor(() => expect(mocked.createReading).toHaveBeenCalledWith('a1', 'jeton', expect.objectContaining({ id: 'r1', ph: 7, notes: 'Filtre rincé', takenAt: kept.takenAt })));
    expect(await screen.findByText('Filtre rincé')).toBeInTheDocument();
  });

  it('réponse perdue : le second envoi porte le même identifiant, le relevé suivant un autre', async () => {
    setup();
    mocked.createReading.mockRejectedValueOnce(new Error('délai dépassé')).mockImplementation(async (_a, _t, input: Reading) => ({ ...reading('x', 0, {}), ...input }));
    show();
    const submit = async (value: string) => {
      fireEvent.change(await field(/^pH/), { target: { value } });
      fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le relevé' }));
    };
    await submit('7');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await submit('7');
    expect(await screen.findByText(/^Premier relevé enregistré\. La mesure comparée est dans sa plage\. Au prochain/)).toBeInTheDocument();
    await submit('7,1');
    await waitFor(() => expect(mocked.createReading).toHaveBeenCalledTimes(3));
    const ids = mocked.createReading.mock.calls.map(([, , input]) => input.id);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it('« Rétablir » qui échoue reste proposé', async () => {
    setup({ readings: [reading('r1', 0, { ph: 7 })] });
    mocked.deleteReading.mockRejectedValue(new ApiError(404, 'Reading not found'));
    mocked.createReading.mockRejectedValueOnce(new Error('hors ligne')).mockResolvedValue(reading('r1', 0, { ph: 7 }));
    show();
    fireEvent.click(await screen.findByRole('button', { name: /^Supprimer le relevé/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Rétablir' }));
    await waitFor(() => expect(mocked.createReading).toHaveBeenCalledTimes(1));
    fireEvent.click(await screen.findByRole('button', { name: 'Rétablir' }));
    expect(await screen.findAllByRole('button', { name: /^Supprimer le relevé/ })).toHaveLength(1);
  });

  it('une valeur inchangée se reprend d’un appui ; le dernier changement d’eau est rappelé', async () => {
    setup({ readings: [reading('r1', 9, { temperatureC: 25.5, waterChangePercent: 30 })] });
    show();
    fireEvent.click(await screen.findByRole('button', { name: /^Température de l’eau : reprendre la dernière valeur, 25,5/ }));
    expect(await field(/Température de l’eau/)).toHaveValue('25,5');
    expect(screen.getByText(/^Dernier changement d’eau : il y a 9 jours \(30\s%\)\.$/)).toBeInTheDocument();
  });

  it('une mesure hors plage vieille de plusieurs mois n’alerte plus', async () => {
    setup({ readings: [reading('r1', 90, { ammonia: 1 })] });
    show();
    expect(await screen.findByRole('heading', { name: 'Ammoniac' })).toBeInTheDocument();
    expect(screen.queryByText(/changer la moitié de l’eau/)).toBeNull();
    expect(screen.queryByText(/appelez votre vétérinaire/)).toBeNull();
  });

  it('crevettes : la consigne écrite pour des poissons (moitié de l’eau chaque jour) n’est pas donnée', async () => {
    setup({ species: { scientificName: 'Neocaridina davidi', class: '', profile: { category: 'insecte' } }, readings: [reading('r1', 0, { ammonia: 1 })] });
    show();
    expect(await screen.findByText(/Les changements d’eau partiels/)).toBeInTheDocument();
    expect(screen.queryByText(/changer la moitié de l’eau/)).toBeNull();
  });

  it('type d’habitat changé pendant la saisie : seules les mesures à l’écran sont lues et envoyées', async () => {
    setup({ species: TANG });
    mocked.createReading.mockResolvedValue(reading('x', 0, { humidity: 60 }));
    show();
    const kind = await screen.findByLabelText('Type d’habitat');
    fireEvent.change(await field(/^pH/), { target: { value: 'sept' } });
    fireEvent.click(screen.getByRole('button', { name: /^20\s%$/ }));
    fireEvent.change(kind, { target: { value: 'terrarium' } });
    fireEvent.change(await field(/^Humidité/), { target: { value: '60' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le relevé' }));
    await waitFor(() => expect(mocked.createReading).toHaveBeenCalledWith('a1', 'jeton', { humidity: 60, id: expect.stringMatching(UUID) }));
  });

  it('type d’habitat changé : une mesure déjà remplie reste visible, jamais envoyée en cachette', async () => {
    setup({ species: TANG });
    show();
    fireEvent.change(await field(/GH/), { target: { value: '8' } });
    fireEvent.change(screen.getByLabelText('Type d’habitat'), { target: { value: 'aquaterrarium' } });
    expect(await field(/GH/)).toHaveValue('8');
  });

  it('réponse perdue le matin, autre relevé le soir : il ne remplace pas le premier', async () => {
    setup();
    mocked.createReading.mockRejectedValueOnce(new Error('délai dépassé')).mockResolvedValue(reading('x', 0, { ph: 7 }));
    show();
    fireEvent.change(await field(/^pH/), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le relevé' }));
    await screen.findByRole('alert');
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 10 * 3600_000);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le relevé' }));
    });
    clock.mockRestore();
    const [first, second] = mocked.createReading.mock.calls.map(([, , input]) => input.id);
    expect(second).not.toBe(first);
  });

  it('modifier : une date vidée est refusée, une mesure à zéro reste visible', async () => {
    setup({ readings: [reading('r1', 3, { ph: 7, kh: 0 })] });
    show();
    fireEvent.click(await screen.findByRole('button', { name: /^Modifier le relevé/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('textbox', { name: /KH/ })).toHaveValue('0');
    const date = within(dialog).getByLabelText('Date et heure du relevé');
    fireEvent.change(date, { target: { value: '' } });
    expect(date).toHaveValue('');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    expect(date).toHaveAccessibleDescription('Choisissez une date passée.');
    expect(mocked.updateReading).not.toHaveBeenCalled();
  });

  it('« Rétablir » l’unique relevé échoue : l’erreur se lit ; le focus est sur « Rétablir »', async () => {
    setup({ readings: [reading('r1', 0, { ph: 7 })] });
    mocked.deleteReading.mockResolvedValue(undefined);
    mocked.createReading.mockRejectedValue(new Error('hors ligne'));
    show();
    fireEvent.click(await screen.findByRole('button', { name: /^Supprimer le relevé/ }));
    const undo = await screen.findByRole('button', { name: 'Rétablir' });
    expect(undo).toHaveFocus();
    fireEvent.click(undo);
    expect(await screen.findByText(messages.apiErrors.generic)).toBeInTheDocument();
  });

  it('suite de l’historique illisible : la page et la saisie restent', async () => {
    setup();
    mocked.loadReadings.mockImplementation(async (_id, _token, onPage: (items: Reading[], first: boolean) => boolean) => {
      onPage([reading('r1', 0, { ph: 7 })], true);
      throw new Error('hors ligne');
    });
    show();
    expect(await screen.findByText(/momentanément indisponible/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enregistrer le relevé' })).toBeInTheDocument();
  });

  it('nitrates au-dessus du repère : l’eau du robinet est rappelée dès la frappe et dans l’alerte', async () => {
    setup({ readings: [reading('r1', 0, { nitrate: 30 })] });
    show();
    const nitrate = await field(/^Nitrates/);
    fireEvent.change(nitrate, { target: { value: '30' } });
    expect(nitrate).toHaveAccessibleDescription(/eau du robinet/);
    expect(screen.getAllByText(/eau du robinet/).length).toBeGreaterThanOrEqual(3);
  });

  it('animal archivé : lecture seule', async () => {
    setup({ animal: { archivedAt: '2026-01-01T00:00:00Z' }, readings: [reading('r1', 0, { ph: 7 })] });
    show();
    expect(await screen.findByText(/est archivé/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enregistrer le relevé' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^(Modifier|Supprimer) le relevé/ })).toBeNull();
  });

  it('chien : la page explique au lieu de proposer un formulaire', async () => {
    setup({ species: { scientificName: 'Canis lupus familiaris', class: 'Mammalia' } });
    show();
    expect(await screen.findByRole('heading', { level: 1, name: 'Pas de relevés pour cet animal' })).toBeInTheDocument();
  });
});

describe('carte de la fiche animal', () => {
  it('eau de mer : la densité n’y est qu’une fois', async () => {
    mocked.listReadings.mockResolvedValue({ items: [reading('r1', 0, { temperatureC: 25, salinity: 1.03, ph: 8 })], nextCursor: null });
    show(<HabitatReadingsCardContent animalId="a1" scientificName="Amphiprion ocellaris" animalClass="poisson" />);
    expect(await screen.findAllByText('Densité de l’eau')).toHaveLength(1);
  });

  it('met en tête ce qui sort de la plage et mène à la page', async () => {
    mocked.listReadings.mockResolvedValue({ items: [reading('r1', 0, { temperatureC: 25, ph: 7, nitrite: 1 }), reading('r0', 8, { waterChangePercent: 20 })], nextCursor: null });
    show(<HabitatReadingsCardContent animalId="a1" scientificName="Betta splendens" animalClass="poisson" />);
    expect(await screen.findByText('Au-dessus')).toBeInTheDocument();
    expect(screen.getAllByRole('term')[0]).toHaveTextContent('Nitrites');
    expect(screen.getByText(/Dernier changement d’eau : il y a 8 jours \(20\s%\)/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir et ajouter' })).toHaveAttribute('href', '/mes-animaux/a1/releves');
  });

  it('service indisponible : la carte garde son lien', async () => {
    mocked.listReadings.mockRejectedValue(new Error('hors ligne'));
    show(<HabitatReadingsCardContent animalId="a1" scientificName="Betta splendens" animalClass="poisson" />);
    expect(await screen.findByText(/gardez vos mesures/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Noter un relevé' })).toBeInTheDocument();
  });
});
