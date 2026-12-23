import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../messages/fr.json';
import { gameCards, readDeck, saveDeck } from '@/lib/dangers/game';
import DangerGame from '../game/DangerGame';
import type { DangerTexts } from '../texts';

jest.unmock('next-intl');
jest.mock('@/i18n/navigation', () => ({
  Link: ({ children, href, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={String(href)} {...rest}>
      {children}
    </a>
  ),
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, token: null, isLoading: false }) }));
const mockAnimals: { id: string; name: string; group: 'cat' | 'rodent' }[] = [];
jest.mock('../useMyDangerAnimals', () => ({ useMyDangerAnimals: () => ({ list: mockAnimals, complete: true }) }));

const open = () =>
  render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      <DangerGame texts={messages.dangersData as unknown as DangerTexts} />
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  localStorage.clear();
  mockAnimals.length = 0;
});

it('joue dix cartes pour son chat, corrige avec la source, puis dit quoi retenir, erreurs d’abord', () => {
  mockAnimals.push({ id: 'a1', name: 'Mimi', group: 'cat' });
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Commencer' }));
  const names = new Map(gameCards('cat').map((card) => [card.item.id, card]));
  const round = () => readDeck('appareil')!;
  expect(round().animal).toBe('Mimi');
  for (let i = 0; i < 10; i++) {
    // Toujours la réponse la plus confiante : tout ce qui est plus grave devient une erreur.
    fireEvent.click(screen.getByRole('button', { name: /Admis en petite quantité/ }));
    const card = names.get(round().ids[i])!;
    expect(screen.getByRole('link', { name: /^Source : / }).getAttribute('href')).toBe(card.source);
    fireEvent.click(screen.getByRole('button', { name: i === 9 ? 'Voir ce qu’il faut retenir' : 'Carte suivante' }));
  }
  expect(screen.getByRole('heading', { name: 'À retenir pour Mimi' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: /sur 10$/ })).toBeTruthy();
  const rows = screen.getAllByRole('listitem').filter((row) => row.closest('[aria-labelledby="deck-remember"]'));
  expect(rows).toHaveLength(10);
  expect(rows[0].textContent).toContain('Votre réponse');
  expect(rows[9].textContent).not.toContain('Votre réponse');
  expect(screen.getByRole('link', { name: /Toutes les fiches/ }).getAttribute('href')).toBe('/dangers?groupe=cat');
});

it('dit quand les sources ne suffisent pas pour son animal', () => {
  mockAnimals.push({ id: 'a2', name: 'Noisette', group: 'rodent' });
  open();
  expect(screen.getByText(/Trop peu de cas sont établis/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Commencer' })).toBeNull();
});

it('garde le numéro d’urgence à un geste', () => {
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Un animal a avalé quelque chose ?' }));
  expect(screen.getAllByRole('link').some((link) => link.getAttribute('href')?.startsWith('tel:'))).toBe(true);
});

it('ne reproche jamais « dangereux » devant une carte à éviter ou limiter', () => {
  const ids = gameCards('cat').filter(({ level }) => level === 'caution').slice(0, 2).map(({ item }) => item.id);
  saveDeck('appareil', { group: 'cat', animal: 'Mimi', ids, answers: [], feedback: false });
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Reprendre' }));
  for (const next of ['Carte suivante', 'Voir ce qu’il faut retenir']) {
    fireEvent.click(screen.getByRole('button', { name: 'Dangereux' }));
    expect(screen.getByRole('heading', { name: 'La prudence est justifiée' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: next }));
  }
  expect(screen.getByRole('heading', { name: '2 cartes bien classées sur 2' })).toBeTruthy();
});
