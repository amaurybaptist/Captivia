import { render, screen, within } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';

jest.mock('@/i18n/navigation', () => ({
  Link: ({ children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props}>{children}</a>,
}));
jest.mock('next-intl', () => ({
  useLocale: () => 'en',
  useTranslations: (namespace?: string) => {
    const messages = jest.requireActual('../../../messages/en.json');
    const lookup = (name: string) => (namespace ? `${namespace}.${name}` : name).split('.').reduce<unknown>((value, part) =>
      value && typeof value === 'object' ? (value as Record<string, unknown>)[part] : undefined, messages);
    return Object.assign((key: string) => String(lookup(key) ?? key), { has: (key: string) => typeof lookup(key) === 'string' });
  },
}));

import { foodOf } from '@/lib/shop/food';
import { EquipmentSection, FeedingSection } from '../[locale]/(app)/species/[id]/_components/sections';

it('traduit le matériel de base et affiche sa source consultable', () => {
  const source = 'https://www.gov.uk/government/publications/code-of-practice-for-the-welfare-of-dogs';
  render(<EquipmentSection latin="Canis lupus familiaris" equipment={{
    recommendations: [{ id: 'dog-bed', category: 'couchage', label: 'Panier ou coussin adapté à la taille', labelKey: 'bed' }],
    sources: [source],
  }} />);
  expect(screen.getByText('Bed or cushion suited to the animal’s size')).toBeInTheDocument();
  expect(screen.queryByText('Panier ou coussin adapté à la taille')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'gov.uk' })).toHaveAttribute('href', source);
});

it('chaque article mène à sa recherche dans le magasin du pays ; dans le doute, pas de lien', () => {
  localStorage.setItem('captivia.legal-country', 'FR');
  render(<EquipmentSection latin="Tiliqua gigas" category="reptile" equipment={{
    recommendations: [
      { id: '1', category: 'thermostat', label: 'Thermostat', labelKey: 'thermostat' },
      { id: '2', category: 'inconnu', label: 'Autre chose' },
    ],
  }} />);
  const links = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
  expect(links).toEqual(['https://www.amazon.fr/s?k=thermostat%20terrarium', '/magasin?rayon=terrarium']);
});

it('lapin : la liste sourcée remplace « Enclos », chaque article a son lien', () => {
  localStorage.setItem('captivia.legal-country', 'FR');
  render(<EquipmentSection latin="Oryctolagus cuniculus" category="mammifère" equipment={{ recommendations: [{ id: '1', category: 'enclos', label: 'Enclos', labelKey: 'enclosure' }] }} />);
  const rows = screen.getAllByRole('listitem');
  expect(rows).toHaveLength(8);
  for (const row of rows) expect(within(row).getByRole('link')).toHaveAttribute('href', expect.stringMatching(/^https:\/\/www\.amazon\.fr\/s\?k=.*lapin$/));
  expect(screen.getByRole('link', { name: 'rspca.org.uk' })).toBeInTheDocument();
});

it('espèce de l’atelier : sa liste, ses quantités et le lien vers l’atelier, même sans réponse du serveur', async () => {
  localStorage.setItem('captivia.legal-country', 'FR');
  render(<EquipmentSection latin="Eublepharis macularius" category="reptile" equipment={null} />);
  expect(await screen.findByText('Terrarium')).toBeInTheDocument();
  expect(screen.getAllByRole('listitem').length).toBeGreaterThan(8);
  expect(screen.queryByText('Trial run')).not.toBeInTheDocument();
  expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toContain('/habitat?espece=leopard');
});

it('sans liste connue ni matériel utile, pas de section', () => {
  const { container } = render(<EquipmentSection latin="Equus ferus caballus" equipment={{ recommendations: [{ id: '1', category: 'enclos', label: 'Enclos', labelKey: 'enclosure' }] }} />);
  expect(container).toBeEmptyDOMElement();
});

it('alimentation : un aliment à acheter ; insectes vivants seulement là où un magasin en vend', () => {
  const feeding = { dietType: 'insectivore' };
  const food = foodOf({ scientificName: 'Eublepharis macularius' });
  localStorage.setItem('captivia.legal-country', 'FR');
  const { unmount } = render(<FeedingSection feeding={feeding} food={food} />);
  expect(screen.getAllByRole('link')[0]).toHaveAttribute('href', expect.stringContaining('lafermetropicale.com/recherche?controller=search&s=grillons'));
  unmount();
  localStorage.setItem('captivia.legal-country', 'CH');
  render(<FeedingSection feeding={feeding} food={food} />);
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
});
