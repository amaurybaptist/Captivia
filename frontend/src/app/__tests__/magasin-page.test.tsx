import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { AnchorHTMLAttributes } from 'react';
import { parseAffiliateLinks } from '@/lib/shop/affiliate';
import type { Shop, ShopCountry } from '@/lib/shop/shops';
import fr from '../../../messages/fr.json';
import MagasinPage from '../[locale]/(app)/magasin/page';

jest.unmock('next-intl');
jest.mock('@/i18n/navigation', () => ({
  Link: ({ children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props}>{children}</a>,
}));

// Le réglage est lu au chargement du module : on fait passer par les mêmes fonctions celui de chaque essai.
let mockPrograms: ReadonlyMap<string, string> = new Map();
jest.mock('@/lib/shop/affiliate', () => {
  const real = jest.requireActual<typeof import('@/lib/shop/affiliate')>('@/lib/shop/affiliate');
  return {
    ...real,
    isAffiliated: (country: ShopCountry, shop: Shop) => real.isAffiliated(country, shop, mockPrograms),
    affiliateHref: (country: ShopCountry, shop: Shop, href: string) => real.affiliateHref(country, shop, href, mockPrograms),
  };
});

function open(affiliates?: string) {
  mockPrograms = parseAffiliateLinks(affiliates);
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Europe/Paris">
      <MagasinPage />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  localStorage.setItem('captivia.legal-country', 'FR');
  window.history.replaceState({}, '', '/fr/magasin?rayon=terrarium');
});

const online = () => within(screen.getByRole('region', { name: 'Boutiques en ligne' }));
const names = () => online().getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);

it('ouvre le rayon demandé, et le pays choisi reste mémorisé', () => {
  open();
  expect(online().getByLabelText('Rayon', { exact: true })).toHaveValue('terrarium');
  expect(names()).toContain('La Ferme Tropicale');
  expect(names()).not.toContain('Wanimo');
  expect(online().getByRole('status')).toHaveTextContent(`${names().length} magasins`);
  expect(screen.getByRole('region', { name: 'Animaleries près de chez vous' })).toBeVisible();

  fireEvent.change(online().getByLabelText('Rayon', { exact: true }), { target: { value: '' } });
  expect(names()).toContain('Wanimo');
  fireEvent.change(screen.getByLabelText('Pays'), { target: { value: 'BE' } });
  expect(names()).toContain('Ornibird');
  expect(localStorage.getItem('captivia.legal-country')).toBe('BE');
});

it('sans programme : liens ordinaires, aucune mention d’affiliation', () => {
  open();
  const amazon = screen.getByRole('link', { name: /Voir le site Amazon/ });
  expect(amazon).toHaveAttribute('href', 'https://www.amazon.fr/');
  expect(amazon).toHaveAttribute('rel', 'noopener noreferrer');
  expect(document.body).not.toHaveTextContent(/affilié|Partenaire Amazon/);
});

it('programme actif : lien suivi, « Lien affilié », avertissement et provenance visible du programme', () => {
  open('FR.amazon=captivia-21');
  fireEvent.change(screen.getByLabelText('Article à chercher'), { target: { value: 'thermostat' } });
  const amazon = screen.getByRole('link', { name: /Chercher l’article Amazon/ });
  expect(amazon).toHaveAttribute('href', 'https://www.amazon.fr/s?k=thermostat&tag=captivia-21');
  expect(amazon).toHaveAttribute('rel', 'noopener sponsored');
  expect(amazon).toHaveAttribute('referrerpolicy', 'origin');
  expect(screen.getAllByText('Lien affilié')).toHaveLength(1);
  expect(screen.getByText(/Captivia touche une commission/)).toBeInTheDocument();
  expect(screen.getByText(/En tant que Partenaire Amazon/)).toBeInTheDocument();
  // Les autres magasins restent des liens ordinaires.
  expect(screen.getByRole('link', { name: /Chercher l’article zooplus/ })).toHaveAttribute('rel', 'noopener noreferrer');
});
