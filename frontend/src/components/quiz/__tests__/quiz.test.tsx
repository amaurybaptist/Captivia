import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../messages/fr.json';
import { ApiError } from '@/lib/api';
import type { ContentQuestion } from '@/lib/quiz/content';
import type { RankedAnswer, RankedQuestion, RankedRun } from '@/lib/quiz/ranked';
import { THEMES, type QuizAnimal } from '@/lib/quiz/types';
import QuizApp from '../QuizApp';

jest.unmock('next-intl');

/** Navigation réduite à l'adresse : `?partie=` décide de l'écran. */
let search = '';
let rerenderPage: () => void = () => undefined;
const navigate = (href: string) => {
  search = href.split('?')[1] ?? '';
  rerenderPage();
};
const router = { push: jest.fn(navigate), replace: jest.fn(navigate) };
jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(search) }));
jest.mock('@/i18n/navigation', () => ({
  useRouter: () => router,
  Link: ({ children, href, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={String(href)} {...rest}>
      {children}
    </a>
  ),
}));
const auth = { user: null as { id: string; isGuest?: boolean } | null, token: null as string | null, isLoading: false };
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));

const ostrich: QuizAnimal = {
  taxon: 'Struthio camelus',
  name: 'Autruche',
  sheetId: 2495150,
  wikipediaUrl: 'https://fr.wikipedia.org/w/index.php?search=Struthio',
  adwUrl: 'https://animaldiversity.org/accounts/Struthio_camelus/',
  image: null,
};
const bank: ContentQuestion[] = THEMES.flatMap((theme) =>
  [0, 1].map((i) => ({
    id: `${theme}-${i}`,
    theme,
    difficulty: 'easy' as const,
    prompt: `Question ${theme} ${i}`,
    options: ['Juste', 'Faux A', 'Faux B', 'Faux C'],
    explanation: `Explication ${theme} ${i}`,
    animal: { ...ostrich, taxon: `${theme} ${i}`, name: `Animal ${theme} ${i}` },
  })),
);
const mockLoadQuestions = jest.fn();
jest.mock('@/lib/quiz/content', () => ({
  quizLocale: (value: string) => value,
  loadQuestions: (...args: unknown[]) => mockLoadQuestions(...args),
  loadPhotoQuestions: jest.fn(),
  loadAnimal: async () => ostrich,
}));
const api = {
  startRankedRun: jest.fn(),
  currentRankedRun: jest.fn(),
  submitRankedAnswer: jest.fn(),
  loadLeaderboard: jest.fn(),
  loadMyRank: jest.fn(),
};
jest.mock('@/lib/quiz/ranked', () => ({
  playerName: jest.requireActual('@/lib/quiz/ranked').playerName,
  startRankedRun: (...a: unknown[]) => api.startRankedRun(...a),
  currentRankedRun: (...a: unknown[]) => api.currentRankedRun(...a),
  submitRankedAnswer: (...a: unknown[]) => api.submitRankedAnswer(...a),
  loadLeaderboard: (...a: unknown[]) => api.loadLeaderboard(...a),
  loadMyRank: (...a: unknown[]) => api.loadMyRank(...a),
}));

const page = () => (
  <NextIntlClientProvider locale="fr" messages={messages}>
    <QuizApp />
  </NextIntlClientProvider>
);
function open() {
  const view = render(page());
  rerenderPage = () => view.rerender(page());
  return view;
}
const button = (name: string | RegExp) => screen.findByRole('button', { name });
const choice = (label: string) => screen.findByRole('button', { name: new RegExp(`^${label}`) });

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  search = '';
  Object.assign(auth, { user: null, token: null, isLoading: false });
  mockLoadQuestions.mockResolvedValue(bank);
  api.loadLeaderboard.mockResolvedValue({ entries: [], totalPlayers: 0 });
  api.loadMyRank.mockResolvedValue({ code: '', best: null });
  api.currentRankedRun.mockResolvedValue(null);
});

describe('partie libre', () => {
  const play = async (right: boolean) => {
    fireEvent.click(await choice(right ? 'Juste' : 'Faux A'));
    fireEvent.click(await button(/Question suivante|Voir le résultat/));
  };

  it('corrige et explique chaque réponse, avec des sources, puis donne de quoi réviser', async () => {
    open();
    fireEvent.click(await button('Commencer'));
    fireEvent.click(await choice('Faux A'));

    expect(screen.getByRole('heading', { name: 'La bonne réponse : Juste' })).toHaveFocus();
    expect(screen.getByText(/^Explication /)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Juste \(Bonne réponse\)/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Faux A \(Votre réponse\)/ })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Fiche Captivia' })).toHaveAttribute('href', '/species/2495150');
    expect(screen.getByRole('link', { name: 'Wikipédia' })).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(screen.getByRole('link', { name: /Animal Diversity Web/ })).toBeInTheDocument();

    fireEvent.click(await button('Question suivante'));
    for (let i = 0; i < 9; i++) await play(true);

    expect(screen.getByRole('heading', { name: '9 bonnes réponses sur 10' })).toHaveFocus();
    expect(screen.getByText('Votre meilleur score à ce réglage : 9.')).toBeInTheDocument();
    const missed = screen.getByRole('region', { name: 'À revoir' });
    expect(within(missed).getAllByRole('heading', { level: 3 })).toHaveLength(1);
    expect(within(screen.getByRole('region', { name: 'Fiches à relire' })).getAllByRole('link')).toHaveLength(10);

    // La reprise des erreurs ne touche pas au record.
    fireEvent.click(await button('Revoir la question manquée'));
    await play(true);
    expect(screen.getByText('Reprise de vos erreurs')).toBeInTheDocument();
    expect(screen.queryByText(/meilleur score/)).not.toBeInTheDocument();
  });

  it('se retrouve après un rechargement, à la même question et avec le même score', async () => {
    const first = open();
    fireEvent.click(await button('Commencer'));
    await play(true);
    const prompt = (await screen.findByRole('heading', { level: 2 })).textContent;
    first.unmount();

    const second = open(); // même adresse : la partie s'ouvre directement
    expect(await screen.findByRole('heading', { level: 2, name: prompt! })).toBeInTheDocument();
    expect(screen.getByText('Question 2 sur 10')).toBeInTheDocument();
    expect(screen.getByText('Score : 1')).toBeInTheDocument();
    second.unmount();

    search = ''; // depuis l'accueil du quiz, elle est proposée à la reprise
    open();
    expect(await screen.findByText('Une partie est en cours')).toBeInTheDocument();
    fireEvent.click(await button('Reprendre'));
    expect(await screen.findByRole('heading', { level: 2, name: prompt! })).toBeInTheDocument();
  });

  it('se joue au clavier, seulement quand le focus est dans la partie', async () => {
    open();
    fireEvent.click(await button('Commencer'));
    const question = await screen.findByRole('heading', { level: 2 });
    fireEvent.keyDown(document.body, { key: '1' });
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
    fireEvent.keyDown(question, { key: '1', ctrlKey: true });
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
    fireEvent.keyDown(question, { key: '1' });
    const verdict = screen.getByRole('heading', { level: 3 });
    fireEvent.keyDown(verdict, { key: 'Enter' });
    expect(await screen.findByText('Question 2 sur 10')).toBeInTheDocument();
    // Clavier français : la touche du « 1 » écrit « & » sans la majuscule.
    fireEvent.keyDown(screen.getByRole('heading', { level: 2 }), { key: '&', code: 'Digit1' });
    expect(screen.getByRole('heading', { level: 3 })).toBeInTheDocument();
  });

  it('au chronomètre : attend le signal, se met en pause quand la page est masquée, puis s’arrête à zéro', async () => {
    open();
    fireEvent.click(await screen.findByRole('radio', { name: '30 s' }));
    fireEvent.click(await button('Commencer'));
    await screen.findByRole('heading', { name: 'Prêt ?' });
    jest.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Lancer le chronomètre' }));
      act(() => jest.advanceTimersByTime(10_000));
      expect(screen.getByRole('timer')).toHaveTextContent('20 s');

      const hidden = jest.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      act(() => void document.dispatchEvent(new Event('visibilitychange')));
      hidden.mockRestore();
      expect(screen.getByRole('heading', { name: 'Partie en pause' })).toBeInTheDocument();
      act(() => jest.advanceTimersByTime(60_000));
      expect(screen.getByRole('timer')).toHaveTextContent('20 s');

      fireEvent.click(screen.getByRole('button', { name: 'Reprendre' }));
      act(() => jest.advanceTimersByTime(20_500));
      expect(screen.getByText('Le temps est écoulé')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Aucune réponse cette fois' })).toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });

  it('dit quand les questions ne se chargent pas, et permet de réessayer', async () => {
    mockLoadQuestions.mockRejectedValueOnce(new Error('réseau'));
    open();
    fireEvent.click(await button('Commencer'));
    expect(await screen.findByRole('alert')).toHaveTextContent('n’ont pas pu être chargées');
    fireEvent.click(await button('Commencer'));
    expect(await screen.findByText('Question 1 sur 10')).toBeInTheDocument();
  });
});

describe('partie classée', () => {
  const question = (n: number): RankedQuestion => ({ id: `ranked-${n}`, category: 'birds', prompt: `Classée ${n}`, options: ['A', 'B', 'C', 'D'] });
  const corrected = (n: number, selected: number): RankedAnswer => ({ ...question(n), taxon: ostrich.taxon, selected, answer: 1, correct: selected === 1, explanation: `Correction ${n}` });
  const run: RankedRun = { id: 'r', difficulty: 'hard', total: 20, score: 0, completed: false, minAnswerMs: 0, answers: [], question: question(1) };
  const signIn = (isGuest = false) => Object.assign(auth, { user: { id: 'u1', isGuest }, token: 'jeton' });

  it('demande un compte aux visiteurs et aux invités, sans appeler l’API à leur place', async () => {
    const view = open();
    expect(await screen.findByRole('link', { name: 'Créer un compte' })).toHaveAttribute('href', '/register');
    view.unmount();
    signIn(true);
    open();
    expect(await screen.findByRole('link', { name: 'Créer un compte' })).not.toHaveAttribute('href', '/register');
    expect(screen.queryByRole('button', { name: 'Commencer une partie classée' })).not.toBeInTheDocument();
    expect(api.currentRankedRun).not.toHaveBeenCalled();
  });

  it('n’affiche la correction qu’une fois donnée par le serveur, et garde le choix en cas d’échec d’envoi', async () => {
    signIn();
    api.startRankedRun.mockResolvedValue(run);
    api.submitRankedAnswer
      .mockRejectedValueOnce(new ApiError(0, 'hors ligne'))
      .mockResolvedValueOnce({ score: 1, completed: false, answer: corrected(1, 1), question: question(2) });
    open();
    fireEvent.click(await button('Commencer une partie classée'));
    fireEvent.click(await choice('B'));
    expect(screen.getByRole('status')).toHaveTextContent('Correction en cours');
    expect(await screen.findByRole('alert')).toHaveTextContent('Votre réponse n’est pas partie');

    fireEvent.click(await choice('B'));
    expect(await screen.findByRole('heading', { name: 'Bonne réponse' })).toBeInTheDocument();
    expect(screen.getByText('Correction 1')).toBeInTheDocument();
    expect(screen.getByText('Score : 1')).toBeInTheDocument();
    fireEvent.click(await button('Question suivante'));
    expect(await screen.findByRole('heading', { name: 'Classée 2' })).toBeInTheDocument();
  });

  it('reprend la partie en cours sur le serveur après un rechargement, jusqu’au rang final', async () => {
    signIn();
    search = 'partie=classee';
    api.currentRankedRun.mockResolvedValue({ ...run, score: 0, answers: Array.from({ length: 19 }, (_, i) => corrected(i + 1, 0)), question: question(20) });
    api.submitRankedAnswer.mockResolvedValue({ score: 1, completed: true, answer: corrected(20, 1), question: null });
    api.loadMyRank.mockResolvedValue({ code: '00014F2A9B', best: { rank: 3, score: 12, total: 20 } });
    open();
    expect(await screen.findByText('Question 20 sur 20')).toBeInTheDocument();
    fireEvent.click(await choice('B'));
    fireEvent.click(await button('Voir le résultat'));
    expect(await screen.findByRole('heading', { name: '1 bonne réponse sur 20' })).toBeInTheDocument();
    expect(screen.getByText('Vous êtes au rang 3 du classement, avec un meilleur score de 12 sur 20.')).toBeInTheDocument();
  });

  it('revient à la question en cours quand la partie a avancé sur un autre appareil', async () => {
    signIn();
    api.startRankedRun.mockResolvedValue(run);
    api.submitRankedAnswer.mockRejectedValueOnce(new ApiError(409, 'This answer is already recorded.'));
    api.currentRankedRun.mockResolvedValue({ ...run, score: 1, answers: [corrected(1, 1), corrected(2, 0)], question: question(3) });
    open();
    fireEvent.click(await button('Commencer une partie classée'));
    fireEvent.click(await choice('A'));
    expect(await screen.findByRole('heading', { name: 'Classée 3' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('La partie a avancé sur un autre écran');
    expect(screen.getByText('Question 3 sur 20')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('dit que la partie est close quand elle a été terminée ou remplacée ailleurs', async () => {
    signIn();
    api.startRankedRun.mockResolvedValue(run);
    api.submitRankedAnswer.mockRejectedValueOnce(new ApiError(409, 'x', 'QUIZ_RUN_EXPIRED'));
    open();
    fireEvent.click(await button('Commencer une partie classée'));
    fireEvent.click(await choice('A'));
    expect(await screen.findByText(/est terminée ou n’est plus ouverte/)).toBeInTheDocument();
  });

  it('relit la partie sur le serveur quand on y revient par l’historique, au lieu de la reprendre au début', async () => {
    signIn();
    api.startRankedRun.mockResolvedValue(run);
    api.submitRankedAnswer.mockResolvedValue({ score: 1, completed: false, answer: corrected(1, 1), question: question(2) });
    open();
    fireEvent.click(await button('Commencer une partie classée'));
    fireEvent.click(await choice('B'));
    fireEvent.click(await button('Question suivante'));
    api.currentRankedRun.mockResolvedValue({ ...run, score: 1, answers: [corrected(1, 1)], question: question(2) });
    act(() => navigate('/jeu'));
    act(() => navigate('/jeu?partie=classee'));
    expect(await screen.findByRole('heading', { name: 'Classée 2' })).toBeInTheDocument();
    expect(screen.getByText('Question 2 sur 20')).toBeInTheDocument();
  });

  it.each([
    [new ApiError(429, 'x', 'QUIZ_DAILY_LIMIT'), /dix parties classées du jour/],
    [new ApiError(0, 'x'), /Pas de connexion/],
    [new ApiError(500, 'Internal server error'), /n’a pas pu commencer/],
  ])('explique pourquoi une partie ne commence pas (%#)', async (error, text) => {
    signIn();
    api.startRankedRun.mockRejectedValue(error);
    open();
    fireEvent.click(await button('Commencer une partie classée'));
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it('montre le classement sous des noms d’animaux et situe le joueur, même hors des premiers', async () => {
    signIn();
    api.loadLeaderboard.mockResolvedValue({ entries: [{ rank: 1, code: '0000AAAA00', score: 19, total: 20 }], totalPlayers: 64 });
    api.loadMyRank.mockResolvedValue({ code: '00014F2A9B', best: { rank: 60, score: 4, total: 20 } });
    open();
    const table = await screen.findByRole('table', { name: 'Classement, niveau Facile' });
    expect(within(table).getAllByRole('row').map((row) => row.textContent)).toEqual(['RangJoueurScore', '1Loutre AAAA19/20', '60Hérisson 4F2A (vous)4/20']);
    expect(screen.getByText('64 joueurs classés sur douze mois.')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('radio', { name: 'Difficile' })[1]);
    await waitFor(() => expect(api.loadLeaderboard).toHaveBeenLastCalledWith('hard'));
  });
});
