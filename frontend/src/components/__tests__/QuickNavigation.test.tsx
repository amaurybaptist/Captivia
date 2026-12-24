import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { api } from '@/lib/api';
import { QuickNavigation, normalizeSearchText } from '../QuickNavigation';

jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));
jest.mock('@/lib/api', () => ({ api: { searchSpecies: jest.fn() } }));
const search = jest.mocked(api.searchSpecies);

beforeEach(() => { search.mockReset(); });

describe('QuickNavigation', () => {
  it('ouvre le menu vers les fonctions et rubriques, sans communauté fermée', () => {
    render(<QuickNavigation communityOpen={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'home.openMenu' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('link', { name: 'nav.agenda' })).toHaveAttribute('href', '/agenda');
    expect(within(dialog).getByRole('link', { name: 'learnNav.habitat' })).toHaveAttribute('href', '/habitat');
    expect(within(dialog).getByRole('link', { name: 'nav.quick.notifications' })).toHaveAttribute('href', '/parametres/notifications');
    expect(within(dialog).queryByRole('link', { name: 'nav.community' })).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('link', { name: 'nav.agenda' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('la recherche ouvre immédiatement les raccourcis et les filtre sans accents', () => {
    render(<QuickNavigation communityOpen />);
    fireEvent.click(screen.getByRole('button', { name: 'nav.quick.search' }));
    const input = screen.getByRole('searchbox');
    expect(input).toHaveFocus();
    expect(screen.getByRole('link', { name: 'nav.community' })).toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'ági' } });
    expect(normalizeSearchText('ÉSPÈCES')).toBe('especes');
    fireEvent.change(input, { target: { value: 'Habítat' } });
    expect(screen.getByRole('link', { name: 'learnNav.habitat' })).toHaveAttribute('href', '/habitat');
    expect(screen.queryByRole('link', { name: 'nav.agenda' })).not.toBeInTheDocument();
  });

  it('recherche les vraies espèces et ouvre la fiche correspondante', async () => {
    jest.useFakeTimers();
    try {
      search.mockResolvedValue({ results: [{ key: 123, scientificName: 'Python regius', vernacularName: 'Python royal' }] });
      render(<QuickNavigation communityOpen={false} />);
      fireEvent.click(screen.getByRole('button', { name: 'nav.quick.search' }));
      fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Python' } });
      expect(search).not.toHaveBeenCalled();
      await act(async () => { jest.advanceTimersByTime(350); });
      expect(search).toHaveBeenCalledWith('Python', 8, 0);
      expect(screen.getByRole('link', { name: /Python royal/ })).toHaveAttribute('href', '/species/123');
      expect(screen.getByRole('link', { name: 'nav.quick.allSpecies' })).toHaveAttribute('href', '/especes?q=Python');
    } finally { jest.useRealTimers(); }
  });

  it('ne confond pas une panne avec une absence de résultat', async () => {
    jest.useFakeTimers();
    try {
      search.mockRejectedValue(new Error('offline'));
      render(<QuickNavigation communityOpen={false} />);
      fireEvent.click(screen.getByRole('button', { name: 'nav.quick.search' }));
      fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'chat' } });
      await act(async () => { jest.advanceTimersByTime(350); });
      expect(screen.getByRole('status')).toHaveTextContent('nav.quick.unavailable');
    } finally { jest.useRealTimers(); }
  });
});
