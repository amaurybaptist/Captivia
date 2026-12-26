import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { render, screen, within } from '@testing-library/react';
import { usePathname } from '@/i18n/navigation';
import { LearnNav } from '../LearnNav';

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
  it('réunit fiches, atelier, dangers, guides et quiz ; la rubrique ouverte est signalée', () => {
    at('/habitat');
    render(<LearnNav />);
    const nav = screen.getByRole('navigation', { name: 'learnNav.label' });
    expect(within(nav).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/especes', '/habitat', '/dangers', '/guides', '/jeu', '/veterinaires', '/magasin']);
    expect(within(nav).getByRole('link', { current: 'page' })).toHaveTextContent('learnNav.habitat');
  });

  it.each(['/mes-animaux', '/agenda', '/parametres', '/magasin'])('%s : pas de sommaire', (path) => {
    at(path);
    render(<LearnNav />);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });
});
