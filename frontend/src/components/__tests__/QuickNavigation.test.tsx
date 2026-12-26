import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { api } from '@/lib/api';
import { QuickNavigation } from '../QuickNavigation';
import { normalizeSearchText } from '../QuickNavigationDialog';

jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));
jest.mock('@/lib/api', () => ({ api: { searchSpecies: jest.fn() } }));
const search = jest.mocked(api.searchSpecies);

beforeEach(() => { search.mockReset(); });

describe('QuickNavigation', () => {
  it('ouvre le menu vers les fonctions et annonce la communauté fermée sans lien', async () => {
    render(<QuickNavigation communityOpen={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'home.openMenu' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('link', { name: 'nav.vets' })).toHaveAttribute('href', '/veterinaires');
    expect(within(dialog).getByRole('link', { name: 'nav.agenda' })).toHaveAttribute('href', '/agenda');
    expect(within(dialog).getByRole('link', { name: 'learnNav.habitat' })).toHaveAttribute('href', '/habitat');
    expect(within(dialog).getByRole('link', { name: 'nav.quick.notifications' })).toHaveAttribute('href', '/parametres/notifications');
    for (const label of ['nav.community', 'nav.quick.communityMessages']) {
      const disabled = within(dialog).getByText(label).parentElement;
      expect(disabled).toHaveAttribute('aria-disabled', 'true');
      expect(disabled).toHaveTextContent('nav.soon');
      expect(within(dialog).queryByRole('link', { name: label })).not.toBeInTheDocument();
    }
    fireEvent.click(within(dialog).getByRole('link', { name: 'nav.agenda' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('la recherche ouvre immédiatement les raccourcis et les filtre sans accents', async () => {
    render(<QuickNavigation communityOpen communityMember />);
    fireEvent.click(screen.getByRole('button', { name: 'nav.quick.search' }));
    const input = await screen.findByRole('searchbox');
    expect(input).toHaveFocus();
    expect(screen.getByRole('link', { name: 'nav.community' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'nav.quick.communityMessages' })).toHaveAttribute('href', '/communaute/messages');
    fireEvent.change(input, { target: { value: 'ági' } });
    expect(normalizeSearchText('ÉSPÈCES')).toBe('especes');
    fireEvent.change(input, { target: { value: 'Habítat' } });
    expect(screen.getByRole('link', { name: 'learnNav.habitat' })).toHaveAttribute('href', '/habitat');
    expect(screen.queryByRole('link', { name: 'nav.agenda' })).not.toBeInTheDocument();
  });

  it('la messagerie ne devient un lien que pour un membre quand la communauté est ouverte', async () => {
    const { rerender } = render(<QuickNavigation communityOpen={false} communityMember />);
    fireEvent.click(screen.getByRole('button', { name: 'home.openMenu' }));
    await screen.findByRole('dialog');
    expect(screen.queryByRole('link', { name: 'nav.quick.communityMessages' })).not.toBeInTheDocument();
    rerender(<QuickNavigation communityOpen communityMember />);
    expect(screen.getByRole('link', { name: 'nav.community' })).toHaveAttribute('href', '/communaute');
    expect(screen.getByRole('link', { name: 'nav.quick.communityMessages' })).toHaveAttribute('href', '/communaute/messages');
    rerender(<QuickNavigation communityOpen communityMember={false} />);
    expect(screen.queryByText('nav.quick.communityMessages')).not.toBeInTheDocument();
  });

  it('recherche les vraies espèces et ouvre la fiche correspondante', async () => {
    jest.useFakeTimers();
    try {
      search.mockResolvedValue({ results: [{ key: 123, scientificName: 'Python regius', vernacularName: 'Python royal' }] });
      render(<QuickNavigation communityOpen={false} />);
      fireEvent.click(screen.getByRole('button', { name: 'nav.quick.search' }));
      fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'Python' } });
      expect(search).not.toHaveBeenCalled();
      await act(async () => { jest.advanceTimersByTime(350); });
      expect(search).toHaveBeenCalledWith('Python', 8, 0);
      expect(screen.getByRole('link', { name: /Python royal/ })).toHaveAttribute('href', '/species/123');
      expect(screen.getByRole('link', { name: 'nav.quick.allSpecies' })).toHaveAttribute('href', '/especes?q=Python');
    } finally { jest.useRealTimers(); }
  });

  it('redirige une recherche vétérinaire vers la ville, sans requête espèces', async () => {
    render(<QuickNavigation communityOpen={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'nav.quick.search' }));
    fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'vétérinaire Andenne' } });
    expect(screen.getByRole('link', { name: 'nav.quick.vetsNear' })).toHaveAttribute('href', '/veterinaires?q=Andenne');
    expect(search).not.toHaveBeenCalled();
  });

  it('ne confond pas une panne avec une absence de résultat', async () => {
    jest.useFakeTimers();
    try {
      search.mockRejectedValue(new Error('offline'));
      render(<QuickNavigation communityOpen={false} />);
      fireEvent.click(screen.getByRole('button', { name: 'nav.quick.search' }));
      fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'chat' } });
      await act(async () => { jest.advanceTimersByTime(350); });
      expect(screen.getByRole('status')).toHaveTextContent('nav.quick.unavailable');
    } finally { jest.useRealTimers(); }
  });
});
