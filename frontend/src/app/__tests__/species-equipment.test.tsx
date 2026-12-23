import { render, screen } from '@testing-library/react';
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

import { EquipmentSection } from '../[locale]/(app)/species/[id]/_components/sections';

it('traduit le matériel de base et affiche sa source consultable', () => {
  const source = 'https://www.gov.uk/government/publications/code-of-practice-for-the-welfare-of-dogs';
  render(<EquipmentSection equipment={{
    recommendations: [{ id: 'dog-bed', category: 'couchage', label: 'Panier ou coussin adapté à la taille', labelKey: 'bed' }],
    sources: [source],
  }} />);
  expect(screen.getByText('Bed or cushion suited to the animal’s size')).toBeInTheDocument();
  expect(screen.queryByText('Panier ou coussin adapté à la taille')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'gov.uk' })).toHaveAttribute('href', source);
});

it('chaque article mène à sa recherche dans le magasin du pays ; dans le doute, pas de lien', () => {
  localStorage.setItem('captivia.legal-country', 'FR');
  render(<EquipmentSection category="reptile" equipment={{
    recommendations: [
      { id: '1', category: 'thermostat', label: 'Thermostat', labelKey: 'thermostat' },
      { id: '2', category: 'inconnu', label: 'Autre chose' },
    ],
  }} />);
  const links = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
  expect(links).toEqual(['https://www.amazon.fr/s?k=thermostat%20terrarium', '/magasin?rayon=terrarium']);
});
