import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { render, screen, within } from '@testing-library/react';
import { usePathname } from '@/i18n/navigation';
import { LEARN_SECTIONS, LearnNav } from '../LearnNav';

jest.mock('@/i18n/navigation', () => ({
  usePathname: jest.fn(),
  Link: ({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const at = (path: string) => (usePathname as jest.Mock).mockReturnValue(path);

describe('LearnNav', () => {
  it('réunit fiches, atelier, guides et quiz ; la rubrique ouverte est signalée', () => {
    at('/habitat');
    render(<LearnNav />);
    const nav = screen.getByRole('navigation', { name: 'learnNav.label' });
    expect(within(nav).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/especes', '/habitat', '/guides', '/jeu']);
    expect(within(nav).getByRole('link', { current: 'page' })).toHaveTextContent('learnNav.habitat');
  });

  it('« Dangers » a sa place, entre l’atelier et les guides, mais n’est pas un lien mort', () => {
    at('/especes');
    render(<LearnNav />);
    expect(LEARN_SECTIONS.map((section) => section.href)).toEqual(['/especes', '/habitat', '/dangers', '/guides', '/jeu']);
    expect(screen.queryByText('learnNav.dangers')).not.toBeInTheDocument();
  });

  it.each(['/mes-animaux', '/agenda', '/parametres'])('%s : pas de sommaire', (path) => {
    at(path);
    render(<LearnNav />);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });
});
