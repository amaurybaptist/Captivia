import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { render, screen, within } from '@testing-library/react';
import { SiteFooter } from '../SiteFooter';
import { isShipped } from '@/lib/shipped-features';

jest.mock('next-intl', () => ({
  useTranslations: (namespace: string) => (key: string) => `${namespace}.${key}`,
}));

jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

jest.mock('@/lib/legal', () => ({
  LEGAL: { serviceName: 'Captivia' },
  LEGAL_ROUTES: {
    legalNotice: '/mentions-legales',
    privacy: '/confidentialite',
    terms: '/cgu',
    sources: '/sources-et-licences',
    accessibility: '/accessibilite',
    transparency: '/transparency',
    accountDeletion: '/suppression-compte',
  },
  contactMailto: () => 'mailto:contact@captivia.test',
}));

function renderFooter() {
  render(<SiteFooter />);
}

describe('SiteFooter', () => {
  it('landmark contentinfo, exclu de l’impression', () => {
    renderFooter();
    expect(screen.getByRole('contentinfo')).toHaveClass('noprint');
  });

  it('navigation légale nommée par son titre visible, 7 pages + contact', () => {
    renderFooter();
    const nav = screen.getByRole('navigation', { name: 'footer.navLabel' });
    expect(within(nav).getByRole('heading', { level: 2, name: 'footer.navLabel' })).toBeInTheDocument();
    const links = within(nav).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/mentions-legales',
      '/confidentialite',
      '/cgu',
      '/sources-et-licences',
      '/accessibilite',
      '/transparency',
      '/suppression-compte',
      'mailto:contact@captivia.test',
    ]);
  });

  it('pages ouvertes à tous, dans une zone à part', () => {
    renderFooter();
    const nav = screen.getByRole('navigation', { name: 'footer.exploreLabel' });
    expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/especes', '/habitat', ...(isShipped('dangers') ? ['/dangers'] : []), '/guides', '/jeu', '/magasin']);
  });

  it('marque, description et copyright de l’année, sans mention d’affiliation (aucun lien affilié affiché)', () => {
    renderFooter();
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'common.appName' })).toHaveAttribute('href', '/');
    expect(within(footer).getByText('footer.description')).toBeInTheDocument();
    expect(footer).not.toHaveTextContent(/amazon/i);
    expect(footer).toHaveTextContent(`© ${new Date().getFullYear()} Captivia · footer.tagline`);
  });
});
