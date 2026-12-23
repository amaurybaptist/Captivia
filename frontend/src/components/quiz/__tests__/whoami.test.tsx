import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../messages/fr.json';
import { localDayKey } from '@/lib/dates';
import { loadRiddles } from '@/lib/quiz/who-am-i/catalog';
import { dailyRiddle } from '@/lib/quiz/who-am-i/daily';
import { readRiddleRound } from '@/lib/quiz/who-am-i/storage';
import { suggestNames } from '@/lib/quiz/who-am-i/suggest';
import WhoAmI from '../whoami/WhoAmI';

jest.unmock('next-intl');
let search = '';
let rerenderPage: () => void = () => undefined;
const navigate = (href: string) => {
  search = href.split('?')[1] ?? '';
  rerenderPage();
};
const router = { push: jest.fn(navigate), replace: jest.fn(navigate), back: jest.fn(() => navigate('')) };
jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(search) }));
jest.mock('@/i18n/navigation', () => ({
  useRouter: () => router,
  Link: ({ children, href, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={String(href)} {...rest}>
      {children}
    </a>
  ),
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, token: null, isLoading: false }) }));

const page = () => (
  <NextIntlClientProvider locale="fr" messages={messages}>
    <WhoAmI />
  </NextIntlClientProvider>
);
const open = () => {
  const view = render(page());
  rerenderPage = () => view.rerender(page());
  return view;
};

beforeEach(() => {
  search = '';
  localStorage.clear();
});

it('propose des noms sans égard aux accents, le début du nom d’abord, à partir de deux lettres', async () => {
  const riddles = await loadRiddles('fr');
  expect(suggestNames(riddles, 'c')).toEqual([]);
  expect(suggestNames(riddles, 'neo')[0]).toBe('Néon bleu');
  expect(suggestNames(riddles, 'cha').length).toBeLessThanOrEqual(6);
});

it('joue l’énigme du jour : indices un à un, saisie au clavier, résultat gardé et partage sans la réponse', async () => {
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.assign(navigator, { clipboard: { writeText } });
  const riddles = await loadRiddles('fr');
  const { riddle, number } = dailyRiddle(riddles, localDayKey(new Date()))!;
  const view = open();
  fireEvent.click(await screen.findByRole('button', { name: 'Jouer l’énigme du jour' }));
  expect(view.container.querySelectorAll('[data-clue]')).toHaveLength(1);
  // Avant la réponse, rien à l'écran ne la donne.
  expect(view.container.textContent).not.toContain(riddle.scientificName);
  fireEvent.click(screen.getByRole('button', { name: 'Voir l’indice suivant' }));
  expect(view.container.querySelectorAll('[data-clue]')).toHaveLength(2);

  const field = screen.getByRole('combobox', { name: 'Votre réponse' });
  fireEvent.change(field, { target: { value: riddle.name.slice(0, -1) } });
  fireEvent.keyDown(field, { key: 'ArrowDown' });
  expect(field.getAttribute('aria-activedescendant')).toBeTruthy();
  fireEvent.keyDown(field, { key: 'Escape' });
  expect(field.getAttribute('aria-expanded')).toBe('false');
  fireEvent.change(field, { target: { value: riddle.name } });
  fireEvent.click(screen.getByRole('button', { name: 'Proposer' }));

  expect(screen.getByRole('heading', { name: `C’était : ${riddle.name}` })).toBeTruthy();
  expect(screen.getByRole('link', { name: `Lire la fiche : ${riddle.name}` }).getAttribute('href')).toBe(`/species/${riddle.speciesId}`);
  expect(readRiddleRound('daily', 'appareil', localDayKey(new Date()))?.round.status).toBe('found');
  fireEvent.click(screen.getByRole('button', { name: 'Partager' }));
  await screen.findByText('Résultat copié, sans la réponse.');
  const shared = writeText.mock.calls[0][0] as string;
  expect(shared).toContain(`n° ${number}`);
  expect(shared.toLowerCase()).not.toContain(riddle.name.toLowerCase());
});

it('enchaîne en partie libre et la reprend depuis l’accueil', async () => {
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Nouvelle énigme' }));
  const first = readRiddleRound('free', 'appareil')!.round.riddleId;
  fireEvent.click(screen.getByRole('button', { name: 'Quitter' }));
  fireEvent.click(screen.getByRole('button', { name: 'Reprendre' }));
  fireEvent.click(screen.getByRole('button', { name: 'Donner la réponse' }));
  fireEvent.click(screen.getByRole('button', { name: 'Nouvelle énigme' }));
  expect(readRiddleRound('free', 'appareil')!.round.riddleId).not.toBe(first);
});

it('garde le verdict affiché quand un double appui renvoie un champ vidé', async () => {
  const riddles = await loadRiddles('fr');
  const { riddle } = dailyRiddle(riddles, localDayKey(new Date()))!;
  search = 'partie=jour';
  open();
  const wrong = riddles.find(({ id }) => id !== riddle.id)!;
  fireEvent.change(await screen.findByRole('combobox'), { target: { value: wrong.name } });
  fireEvent.click(screen.getByRole('button', { name: 'Proposer' }));
  fireEvent.click(screen.getByRole('button', { name: 'Proposer' }));
  expect(screen.getByText('Ce n’est pas cet animal. Voici un indice de plus.')).toBeTruthy();
  expect(readRiddleRound('daily', 'appareil', localDayKey(new Date()))?.round.revealed).toBe(2);
});

it('ne dévoile qu’un indice sur un double appui', async () => {
  search = 'partie=jour';
  open();
  const next = await screen.findByRole('button', { name: 'Voir l’indice suivant' });
  fireEvent.click(next, { detail: 1 });
  fireEvent.click(next, { detail: 2 });
  expect(readRiddleRound('daily', 'appareil', localDayKey(new Date()))?.round.revealed).toBe(2);
});
