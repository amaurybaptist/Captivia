import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import GuidesPage from '../[locale]/(app)/guides/page';

const mockReplace = jest.fn();
jest.mock('next/navigation', () => ({ useSearchParams: jest.fn() }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('@/lib/api', () => ({ api: { getSpecies: jest.fn(), getRecommendedEquipment: jest.fn(), getMyAnimals: jest.fn(), searchSpecies: jest.fn() } }));
jest.mock('next-intl', () => ({
  useLocale: () => 'fr',
  useTranslations: () => Object.assign((key: string) => key, { has: (key: string) => key.startsWith('species.values.size.'), rich: (key: string) => key }),
}));
jest.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ replace: mockReplace }),
  Link: ({ children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { children: ReactNode }) => <a {...props}>{children}</a>,
}));

const mocked = api as jest.Mocked<typeof api>;
// `scrollIntoView` n'existe pas dans jsdom.
const scrollIntoView = jest.fn();
Element.prototype.scrollIntoView = scrollIntoView;
const species = { scientificName: 'Boa constrictor', class: 'Reptilia', profile: { commonNameFr: 'Boa constricteur' } };

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams('species=1'));
  (useAuth as jest.Mock).mockReturnValue({ token: null });
  mocked.getSpecies.mockResolvedValue(species);
  mocked.getRecommendedEquipment.mockResolvedValue({ recommendations: [], sources: [] });
});

it('ne publie pas une dimension sans source et garde les paramètres inconnus explicitement absents', async () => {
  mocked.getSpecies.mockResolvedValue({ ...species, habitat: { minSpaceSize: '999 × 999 cm', tempMin: 123 } });
  render(<GuidesPage />);
  expect(await screen.findByText('guides.noHabitat')).toBeInTheDocument();
  expect(screen.getByText('guides.noDimensions')).toBeInTheDocument();
  expect(screen.queryByText('999 × 999 cm')).not.toBeInTheDocument();
});

it('affiche les exigences propres à l’espèce avec leurs sources', async () => {
  mocked.getSpecies.mockResolvedValue({ ...species, habitat: { minSpaceSize: '200 × 100 × 100 cm', sources: [{ title: 'Source', url: 'https://www.rspca.org.uk/example' }] } });
  render(<GuidesPage />);
  expect(await screen.findByText('200 × 100 × 100 cm')).toBeInTheDocument();
  expect(screen.queryByText('guides.noDimensions')).not.toBeInTheDocument();
});

it('affiche les soins d’habitat sourcés même si la source ne donne pas de température', async () => {
  mocked.getSpecies.mockResolvedValue({ ...species, habitat: {
    habitatType: 'enclos', minSpaceSize: 'Accès à une pâture et à un abri sec.',
    sources: [{ title: 'Source', url: 'https://www.rspca.org.uk/example' }],
  } });
  render(<GuidesPage />);
  expect(await screen.findByText('Accès à une pâture et à un abri sec.')).toBeInTheDocument();
  expect(screen.queryByText('species.temperature')).not.toBeInTheDocument();
  expect(screen.queryByText('guides.noHabitat')).not.toBeInTheDocument();
});

it('une réponse périmée ne remplace pas le guide de la dernière espèce choisie', async () => {
  let resolveFirst!: (value: unknown) => void;
  mocked.getSpecies.mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }));
  const { rerender } = render(<GuidesPage />);
  await waitFor(() => expect(mocked.getSpecies).toHaveBeenCalledWith('1', 'fr'));
  (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams('species=2'));
  mocked.getSpecies.mockResolvedValueOnce({ scientificName: 'Felis catus', class: 'Mammalia', profile: { commonNameFr: 'Chat' } });
  rerender(<GuidesPage />);
  expect(await screen.findByRole('heading', { name: 'Chat' })).toBeInTheDocument();
  await act(async () => { resolveFirst(species); });
  expect(screen.getByRole('heading', { name: 'Chat' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Boa constricteur' })).not.toBeInTheDocument();
});

it('les deux animaux d’une même espèce restent sélectionnables séparément', async () => {
  (useAuth as jest.Mock).mockReturnValue({ token: 'test-token' });
  mocked.getMyAnimals.mockResolvedValue([{ id: 'boa-1', name: 'Kaa', speciesId: 1 }, { id: 'boa-2', name: 'Luna', speciesId: 1 }]);
  render(<GuidesPage />);
  await screen.findByRole('option', { name: 'Luna' });
  fireEvent.change(screen.getByRole('combobox', { name: 'guides.myAnimals' }), { target: { value: 'boa-2' } });
  expect(mockReplace).toHaveBeenLastCalledWith('/guides?species=1&animal=boa-2');
});

it('un poisson demande un choix de milieu et conserve son identité lors du changement', async () => {
  mocked.getSpecies.mockResolvedValue({ scientificName: 'Unknown fish', class: 'Actinopterygii' });
  const { rerender } = render(<GuidesPage />);
  const choice = within((await screen.findByText('guides.chooseWater')).closest('[role]') as HTMLElement);
  expect(choice.getAllByRole('link')).toHaveLength(2);
  expect(choice.getByRole('link', { name: 'guides.categories.freshwater.title' })).toHaveAttribute('href', '/guides?category=freshwater&species=1');
  expect(choice.getByRole('link', { name: 'guides.categories.marine.title' })).toHaveAttribute('href', '/guides?category=marine&species=1');

  // Le milieu choisi, c'est son guide qui vient à l'écran, pas de nouveau l'en-tête de l'espèce.
  (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams('category=marine&species=1'));
  rerender(<GuidesPage />);
  expect(await screen.findByRole('heading', { name: 'guides.categories.marine.title' })).toBeInTheDocument();
  expect(document.activeElement).toBe(screen.getByRole('region', { name: 'guides.categories.marine.title' }));
  expect(screen.getByRole('heading', { name: 'Unknown fish' })).toBeInTheDocument();
});

it('une erreur d’équipement conserve l’accès aux informations de l’espèce, sans bouton vers une boutique', async () => {
  mocked.getRecommendedEquipment.mockRejectedValue(new Error('Unavailable'));
  render(<GuidesPage />);
  expect(await screen.findByRole('heading', { name: 'Boa constricteur' })).toBeInTheDocument();
  expect(screen.getByText('guides.noEquipment')).toBeInTheDocument();
  // Le magasin n'a pas de boutique à montrer : le guide n'y envoie plus.
  expect(document.querySelector('a[href^="/magasin"]')).toBeNull();
});

it('une espèce de l’atelier suit l’atelier : ni autre dimension, ni plan à remplir, et le lien pour l’ouvrir', async () => {
  mocked.getSpecies.mockResolvedValue({
    scientificName: 'Pogona vitticeps (Ahl, 1926)', class: 'Squamata',
    profile: { commonNameFr: 'Dragon barbu', category: 'reptile', scientificName: 'Pogona vitticeps' },
    habitat: { minSpaceSize: '100 × 40 × 40 cm', tempMin: 20, tempMax: 25, sources: [{ url: 'https://www.rspca.org.uk/example' }] },
  });
  render(<GuidesPage />);
  expect(await screen.findByRole('link', { name: 'common.designHabitat' })).toHaveAttribute('href', '/habitat?espece=bearded');
  expect(screen.getByText(/^120 × 60 × 60\scm$/)).toBeInTheDocument();
  expect(screen.queryByText('100 × 40 × 40 cm')).not.toBeInTheDocument();
  expect(screen.queryByText('guides.planTitle')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'guides.categories.reptiles.title' })).toBeInTheDocument();
});

it('un poisson de l’atelier n’a pas à choisir son eau', async () => {
  mocked.getSpecies.mockResolvedValue({ scientificName: 'Amphiprion ocellaris', class: 'Actinopterygii' });
  render(<GuidesPage />);
  expect(await screen.findByRole('heading', { name: 'guides.categories.marine.title' })).toBeInTheDocument();
  expect(screen.queryByText('guides.chooseWater')).not.toBeInTheDocument();
});

it('le seul animal du compte ouvre son guide sans rien choisir', async () => {
  (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams());
  (useAuth as jest.Mock).mockReturnValue({ token: 'test-token' });
  mocked.getMyAnimals.mockResolvedValue([{ id: 'boa-1', name: 'Kaa', speciesId: 1 }]);
  render(<GuidesPage />);
  expect(await screen.findByRole('heading', { name: 'Boa constricteur' })).toBeInTheDocument();
  expect(mocked.getSpecies).toHaveBeenCalledWith('1', 'fr');
  expect(screen.queryByText('guides.start')).not.toBeInTheDocument();
  // La page s'ouvre en haut : rien ne défile sans un geste de la personne.
  expect(scrollIntoView).not.toHaveBeenCalled();
});

it('le guide choisi est amené à l’écran et reçoit le focus', async () => {
  (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams());
  const { rerender } = render(<GuidesPage />);
  expect(screen.getByText('guides.start')).toBeInTheDocument();
  (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams('category=birds'));
  rerender(<GuidesPage />);
  const title = await screen.findByRole('heading', { name: 'guides.categories.birds.title' });
  expect(scrollIntoView).toHaveBeenCalled();
  expect(document.activeElement).toContainElement(title);
  expect(screen.queryByText('guides.start')).not.toBeInTheDocument();
});

it.each(['dogs', 'cats'])('%s : des zones de vie, pas un plan coté', async (category) => {
  (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams(`category=${category}`));
  render(<GuidesPage />);
  expect(await screen.findByRole('region', { name: 'title' })).toHaveTextContent(`${category}.toilet.text`);
  expect(screen.queryByText('planTitle')).not.toBeInTheDocument();
});

it('garde les coches d’une visite à l’autre', async () => {
  (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams('category=birds'));
  const { unmount } = render(<GuidesPage />);
  fireEvent.click(await screen.findByRole('checkbox', { name: 'guides.categories.birds.equipment.e1' }));
  unmount();
  render(<GuidesPage />);
  expect(await screen.findByRole('checkbox', { name: 'guides.categories.birds.equipment.e1' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: 'guides.categories.birds.equipment.e0' })).not.toBeChecked();
});

it('ne présente pas les phrases de la fiche comme du matériel', async () => {
  mocked.getRecommendedEquipment.mockResolvedValue({ recommendations: [
    { id: 'habitat-1-decoration', category: 'decoration', label: 'Cachettes, plantes vivantes, peu activité jour' },
    { id: 'rec-1', category: 'thermostat', label: 'Thermostat à impulsion', size: 'medium' },
  ] });
  render(<GuidesPage />);
  expect(await screen.findByText('Thermostat à impulsion')).toBeInTheDocument();
  expect(screen.queryByText(/peu activité jour/)).not.toBeInTheDocument();
  // La taille s'écrit dans la langue de la personne, pas dans celle de la base.
  expect(screen.queryByText('medium')).not.toBeInTheDocument();
  expect(screen.getByText('species.values.size.medium')).toBeInTheDocument();
});

it('un animal sauvage n’a ni guide d’installation, ni matériel, ni lien vers le magasin', async () => {
  mocked.getSpecies.mockResolvedValue({
    scientificName: 'Orycteropus afer', class: 'Mammalia', profile: { commonNameFr: 'Oryctérope', scientificName: 'Orycteropus afer', category: 'mammifère' },
    habitat: { habitatType: 'libre', minSpaceSize: 'Savanes d’Afrique.', tempMin: 20, tempMax: 30, sources: [{ title: 'Source', url: 'https://example.org/page' }] },
  });
  render(<GuidesPage />);
  expect(await screen.findByText('Savanes d’Afrique.')).toBeInTheDocument();
  for (const key of ['guides.shopForAnimal', 'guides.noEquipment', 'guides.installation', 'guides.unknownCategory', 'species.temperature']) expect(screen.queryByText(key)).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'guides.fullSpecies' })).toBeInTheDocument();
});
