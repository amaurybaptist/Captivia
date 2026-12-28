import type { ReactNode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

jest.mock('next-intl', () => ({
  useLocale: () => 'fr',
  useTranslations: () => Object.assign((key: string) => key, { has: () => false }),
}));
jest.mock('@/i18n/navigation', () => ({ Link: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
jest.mock('next/dynamic', () => (loader: () => Promise<{ default: React.ComponentType }>) => {
  let Loaded: React.ComponentType | null = null;
  void loader().then((module) => { Loaded = module.default; });
  return function Dynamic(props: object) {
    return Loaded ? <Loaded {...props} /> : null;
  };
});

import SpeciesInfoTabs from '../[locale]/(app)/mes-animaux/[id]/_components/SpeciesInfoTabs';
import type { SpeciesData } from '../[locale]/(app)/species/[id]/_components/types';

type Props = Parameters<typeof SpeciesInfoTabs>[0];

/** CRIT-01 : la poule, la perruche, le poisson rouge et le furet recevaient des aliments pour chat. */
const sheet = (speciesId: number, commonNameFr: string, scientificName: string, diet?: string) =>
  ({
    key: speciesId,
    scientificName,
    profile: { speciesId, commonNameFr, scientificName },
    feeding: diet ? { dietType: diet, sources: [{ title: 'Source', url: 'https://www.rspca.org.uk/example' }] } : null,
  }) as unknown as SpeciesData;

async function open(tab: string, props: Partial<Props>) {
  await act(async () => {});
  render(<SpeciesInfoTabs species={null} speciesHealth={null} speciesLegislation={null} speciesEquipment={null} speciesFood={[]} {...props} />);
  await act(async () => {
    fireEvent.mouseDown(screen.getByRole('tab', { name: tab }), { button: 0 });
  });
}

describe('repères de l’espèce sur la page d’un animal', () => {
  it.each([
    ['poule', sheet(5228265, 'Poule domestique', 'Gallus gallus domesticus', 'omnivore')],
    ['perruche', sheet(5347054, 'Perruche ondulée', 'Melopsittacus undulatus', 'granivore')],
    ['poisson rouge', sheet(5210786, 'Poisson rouge', 'Carassius auratus', 'omnivore')],
    ['furet', sheet(5282447, 'Furet domestique', 'Mustela putorius furo', 'carnivore')],
    ['lapin', sheet(5283399, 'Lapin domestique', 'Oryctolagus cuniculus', 'herbivore')],
  ])('%s : repères de la fiche, aucun produit', async (_name, species) => {
    await open('species.food', { species });
    expect(screen.getByRole('link', { name: /Source|rspca/ })).toHaveAttribute('href', 'https://www.rspca.org.uk/example');
    expect(screen.queryByText('animals.sheet.foodProducts')).not.toBeInTheDocument();
    expect(screen.queryByText('animals.sheet.noFeeding')).not.toBeInTheDocument();
  });

  it('furet : l’alerte de prévention reste accessible sans réponse de santé du serveur', async () => {
    await open('species.health', { species: sheet(5282447, 'Furet domestique', 'Mustela putorius furo') });
    expect(screen.getByRole('link', { name: 'source' })).toHaveAttribute('href', 'https://www.msdvetmanual.com/exotic-and-laboratory-animals/ferrets/management-of-ferrets');
  });

  it('chien : les repères d’abord, puis des produits présentés comme une liste avec leur licence', async () => {
    await open('species.food', { species: sheet(5287871, 'Chien', 'Canis familiaris', 'omnivore'), speciesFood: [{ code: '1', product_name: 'Croquettes', brands: 'Marque' }] });
    expect(screen.getByText('Croquettes')).toBeInTheDocument();
    expect(screen.getByText('animals.sheet.foodProductsNote')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ODbL' })).toHaveAttribute('href', 'https://opendatacommons.org/licenses/odbl/1-0/');
  });

  it('sans donnée sourcée : le dit et renvoie au vétérinaire', async () => {
    await open('species.food', { species: sheet(1, 'Boa', 'Boa constrictor') });
    expect(screen.getByText('animals.sheet.noFeeding')).toBeInTheDocument();
  });

  it('animal sauvage : ni soins à la maison ni matériel, l’alimentation d’abord', async () => {
    const equipment = { recommendations: [{ id: 'lamp', label: 'Lampe', category: 'eclairage' }], sources: [] };
    await act(async () => {});
    render(<SpeciesInfoTabs species={sheet(2457884, 'Boiga brune', 'Boiga irregularis')} speciesHealth={null} speciesLegislation={null} speciesEquipment={equipment} speciesFood={[]} />);
    expect(screen.queryByRole('tab', { name: 'species.health' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'species.equipment' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'species.food' })).toHaveAttribute('data-state', 'active');
  });

  it('CRIT-13 : l’onglet Matériel disparaît s’il ne dit que « enclos », la fiche reste à un appui', async () => {
    const generic = { recommendations: [{ id: 'housing', label: "Enclos adapté à l'espèce", labelKey: 'enclosure', category: 'enclos' }], sources: [] };
    const species = sheet(4409282, 'Cheval', 'Equus ferus caballus');
    const { rerender } = render(<SpeciesInfoTabs species={species} speciesHealth={null} speciesLegislation={null} speciesEquipment={generic} speciesFood={[]} />);
    expect(screen.queryByRole('tab', { name: 'species.equipment' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'animals.sheet.habitatOnSpecies' })).toHaveAttribute('href', '/species/4409282#habitat');

    const useful = { ...generic, recommendations: [...generic.recommendations, { id: 'hay', label: 'Râtelier à foin', labelKey: 'hayRack', category: 'alimentation' }] };
    rerender(<SpeciesInfoTabs species={species} speciesHealth={null} speciesLegislation={null} speciesEquipment={useful} speciesFood={[]} />);
    expect(screen.getByRole('tab', { name: 'species.equipment' })).toBeInTheDocument();
  });
  it('lapin : l’onglet Matériel tient sa liste même quand le serveur ne dit que « enclos »', () => {
    const generic = { recommendations: [{ id: 'housing', label: "Enclos adapté à l'espèce", labelKey: 'enclosure', category: 'enclos' }], sources: [] };
    render(<SpeciesInfoTabs species={sheet(5283399, 'Lapin domestique', 'Oryctolagus cuniculus')} speciesHealth={null} speciesLegislation={null} speciesEquipment={generic} speciesFood={[]} />);
    expect(screen.getByRole('tab', { name: 'species.equipment' })).toBeInTheDocument();
  });
});
