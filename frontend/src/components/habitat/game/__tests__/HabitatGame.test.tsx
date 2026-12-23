import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { act, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import de from '../../../../../messages/de.json';
import en from '../../../../../messages/en.json';
import es from '../../../../../messages/es.json';
import messages from '../../../../../messages/fr.json';
import it_ from '../../../../../messages/it.json';
import pt from '../../../../../messages/pt.json';
import { useAuth } from '@/contexts/AuthContext';
import { newRound } from '@/lib/habitat/game/round';
import { buildRound, dailyScenario, dayOf } from '@/lib/habitat/game/scenario';
import { GAME_ADVICE, GAME_PROOFS, GAME_SPECIES_IDS, rightState, topicsOf, withFault } from '@/lib/habitat/game/state';
import { readRound, saveRound } from '@/lib/habitat/game/storage';
import { TOPICS, type Topic } from '@/lib/habitat/game/types';
import { useGameText } from '../useGameText';
import HabitatGame from '../HabitatGame';
import OtherGames from '@/components/quiz/OtherGames';

const mockAddress = { search: '', listeners: new Set<() => void>() };
const mockGo = (href: string) => {
  mockAddress.search = href.split('?')[1] ?? '';
  mockAddress.listeners.forEach((listener) => listener());
};
const mockRouter = { push: jest.fn(mockGo), replace: jest.fn(mockGo), back: jest.fn(() => mockGo('/jeu/habitat')) };

// Les vrais textes : le test joue comme une personne, pluriels et mesures compris.
jest.unmock('next-intl');
jest.mock('next/navigation', () => {
  const { useMemo, useSyncExternalStore } = jest.requireActual('react');
  return {
    useSearchParams: () => {
      const search = useSyncExternalStore(
        (listener: () => void) => {
          mockAddress.listeners.add(listener);
          return () => mockAddress.listeners.delete(listener);
        },
        () => mockAddress.search,
      );
      return useMemo(() => new URLSearchParams(search), [search]);
    },
  };
});
jest.mock('@/i18n/navigation', () => ({
  useRouter: () => mockRouter,
  Link: ({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: jest.fn() }));

const TOPIC = messages.habitatGame.topics;
const open = () =>
  render(
    <NextIntlClientProvider locale="fr" messages={messages} timeZone="Europe/Paris">
      <HabitatGame />
    </NextIntlClientProvider>,
  );
const line = (topic: Topic) => screen.getByRole('checkbox', { name: new RegExp(`^(\\d )?${TOPIC[topic]}`) });
/** Une personne laisse passer un instant entre deux gestes ; `hurried` imite un double toucher. */
let clock = 0;
const press = async (name: string | RegExp, hurried = false) => {
  if (!hurried) clock += 1000;
  await act(async () => {
    const button = screen.getByRole('button', { name });
    const click = createEvent.click(button);
    Object.defineProperty(click, 'timeStamp', { value: clock });
    fireEvent(button, click);
  });
};
const today = dayOf(new Date());

beforeEach(() => {
  mockGo('/jeu/habitat');
  jest.clearAllMocks();
  // jsdom n'a pas de WebGL : la partie se joue sur le plan et la liste.
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  jest.spyOn(performance, 'now').mockImplementation(() => clock);
  localStorage.clear();
  (useAuth as jest.Mock).mockReturnValue({ user: null, token: null, isLoading: false });
});

describe('Qu’est-ce qui cloche ?', () => {
  it('l’habitat du jour se joue de bout en bout sans 3D ni compte', async () => {
    const scenario = dailyScenario(today);
    open();
    expect(screen.getByRole('heading', { level: 1, name: 'Qu’est-ce qui cloche ?' })).toBeInTheDocument();
    await press('Chercher les erreurs');
    expect(mockAddress.search).toBe('partie=jour');
    expect(screen.getByText(`Il y a ${scenario.faults.length} erreurs à trouver.`)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /^Plan vu de dessus/ })).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')).toHaveLength(scenario.rows.length);
    expect(screen.getByRole('button', { name: 'Valider' })).toBeDisabled();

    // Une erreur trouvée, une fausse alerte, le reste passé sous silence.
    const [first, ...others] = scenario.faults;
    const wrong = scenario.rows.find((topic) => !scenario.faults.some((fault) => fault.topic === topic))!;
    fireEvent.click(line(first.topic));
    fireEvent.click(line(wrong));
    expect(screen.getByText('2 lignes cochées')).toBeInTheDocument();
    await press('Valider');

    const verdict = screen.getByRole('heading', { level: 3, name: `1 erreur trouvée sur ${scenario.faults.length}` });
    expect(verdict).toHaveFocus();
    const row = (topic: Topic) => within(document.getElementById(`constat-${topic}`)!);
    expect(row(first.topic).getByText('Trouvée')).toBeInTheDocument();
    expect(row(first.topic).getByRole('link', { name: /^Source : / })).toHaveAttribute('href', first.proof.source);
    others.forEach((fault) => expect(row(fault.topic).getByText('Pas repérée')).toBeInTheDocument());
    expect(row(wrong).getByText('Fausse alerte')).toBeInTheDocument();
    expect(row(wrong).getByText('Rien à corriger ici.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ouvrir cette espèce dans l’atelier' })).toHaveAttribute('href', expect.stringMatching(new RegExp(`^/habitat\\?espece=${scenario.speciesId}&l=${scenario.right.dimensions.width}&`)));

    await press('Réparer l’habitat');
    expect(screen.getByText('L’habitat est réparé.')).toBeInTheDocument();
    await press('Revoir les erreurs');
    await press('Voir le bilan');
    expect(screen.getByRole('heading', { level: 2, name: `1 erreur trouvée sur ${scenario.faults.length}` })).toHaveFocus();
    expect(screen.getByText('1 fausse alerte.')).toBeInTheDocument();
  });

  it('réparer remplace le plan fautif par le plan correct', async () => {
    // Une graine dont le deuxième habitat est trop petit : la taille se lit dans le titre du plan.
    const seed = Array.from({ length: 200 }, (_, i) => `taille-${i}`).find((s) => buildRound(s, 'all')[1].faults.some((fault) => fault.topic === 'size'))!;
    const [first, scenario] = buildRound(seed, 'all');
    saveRound('free', 'appareil', { ...newRound('free', seed), answers: [[first.rows[0]]] });
    mockGo('/jeu/habitat?partie=libre');
    open();
    const plan = () => screen.getByRole('img', { name: /^Plan vu de dessus/ }).getAttribute('aria-label');
    expect(plan()).toContain(`${scenario.found.dimensions.width} × ${scenario.found.dimensions.depth}`);
    scenario.faults.forEach(({ topic }) => fireEvent.click(line(topic)));
    await press('Valider');
    expect(screen.getByRole('heading', { level: 3, name: 'Les 2 erreurs sont trouvées, sans fausse alerte' })).toBeInTheDocument();
    await press('Réparer l’habitat');
    expect(plan()).toContain(`${scenario.right.dimensions.width} × ${scenario.right.dimensions.depth}`);
  });

  it('toucher un numéro du plan coche la ligne correspondante', () => {
    mockGo('/jeu/habitat?partie=jour');
    open();
    const number = within(screen.getByRole('img', { name: /^Plan vu de dessus/ })).getByText('3');
    fireEvent.click(number);
    expect(screen.getAllByRole('checkbox')[2]).toBeChecked();
    fireEvent.click(number);
    expect(screen.getAllByRole('checkbox')[2]).not.toBeChecked();
  });

  it('deux gestes dans le même instant comptent tous les deux', () => {
    mockGo('/jeu/habitat?partie=jour');
    open();
    const boxes = screen.getAllByRole('checkbox');
    act(() => {
      boxes[0].click();
      boxes[1].click();
    });
    expect(screen.getByText('2 lignes cochées')).toBeInTheDocument();
  });

  it('une partie libre reprend au même endroit après un rechargement', async () => {
    const view = open();
    fireEvent.click(screen.getByRole('radio', { name: 'Au sec' }));
    await press('Commencer');
    expect(screen.getByText('Habitat 1 sur 5')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('checkbox')[1]);
    await press('Valider');
    await press('Habitat suivant');
    fireEvent.click(screen.getAllByRole('checkbox')[2]);
    const species = screen.getByRole('heading', { level: 2 }).textContent;
    view.unmount();

    open();
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(species!);
    expect(screen.getByText('Habitat 2 sur 5')).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')[2]).toBeChecked();
    await press('Quitter');
    expect(screen.getByText('Une partie est en cours')).toBeInTheDocument();
    expect(screen.getByText('Au sec · Habitat 2 sur 5')).toBeInTheDocument();
  });

  it('sans partie enregistrée, l’adresse d’une partie libre ramène à l’accueil', async () => {
    mockGo('/jeu/habitat?partie=libre');
    open();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Commencer' })).toBeInTheDocument());
  });

  it('le résultat partagé ne nomme ni l’espèce ni les erreurs', async () => {
    const scenario = dailyScenario(today);
    const write = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: write } });
    mockGo('/jeu/habitat?partie=jour');
    open();
    scenario.faults.forEach(({ topic }) => fireEvent.click(line(topic)));
    const species = screen.getByRole('heading', { level: 2 }).textContent!;
    await press('Valider');
    await press('Voir le bilan');
    await press('Partager le résultat');
    await screen.findByText('Résultat copié.');
    const shared = write.mock.calls[0][0] as string;
    expect(shared).toContain(`${scenario.faults.length} erreurs trouvées sur ${scenario.faults.length}`);
    expect(shared).toMatch(/\/jeu\/habitat$/);
    expect(shared).not.toContain(species);
    scenario.faults.forEach(({ topic }) => expect(shared).not.toContain(TOPIC[topic]));
  });

  it('un indice montre ce qu’il faut à l’espèce, et le bilan le compte', async () => {
    mockGo('/jeu/habitat?partie=jour');
    open();
    await press('Un indice');
    expect(screen.getAllByText(/^Il lui faut/)).toHaveLength(2);
    expect(screen.getByText(/^Comparez les lignes \d et \d/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    await press('Valider');
    await press('Voir le bilan');
    expect(screen.getByText(/1 indice/)).toBeInTheDocument();
  });

  it('depuis le bilan du jour, une partie libre en cours n’est pas effacée', async () => {
    saveRound('free', 'appareil', newRound('free', 'abc'));
    mockGo('/jeu/habitat?partie=jour');
    open();
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    await press('Valider');
    await press('Voir le bilan');
    expect(screen.queryByRole('button', { name: 'Faire une partie libre' })).not.toBeInTheDocument();
    await press('Reprendre la partie libre');
    expect(screen.getByText('Habitat 1 sur 5')).toBeInTheDocument();
    expect(readRound('free', 'appareil', today)?.seed).toBe('abc');
  });

  it('un double toucher ne déclenche pas l’action qui prend la place du bouton', async () => {
    saveRound('free', 'appareil', newRound('free', 'abc'));
    mockGo('/jeu/habitat?partie=libre');
    open();
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    await press('Valider');
    await press('Réparer l’habitat', true);
    expect(readRound('free', 'appareil', today)?.phase).toBe('answer');
    await press('Réparer l’habitat');
    await press('Revoir les erreurs', true);
    expect(readRound('free', 'appareil', today)?.phase).toBe('repaired');
    await press('Habitat suivant');
    await press('Un indice', true);
    expect(readRound('free', 'appareil', today)).toMatchObject({ phase: 'search', hinted: 0 });
  });

  it.each([
    ['answer', 'Réparer l’habitat', 'Revoir les erreurs'],
    ['repaired', 'Revoir les erreurs', 'Réparer l’habitat'],
  ] as const)('une partie reprise en phase %s ignore aussi le double toucher', async (phase, first, second) => {
    saveRound('free', 'appareil', { ...newRound('free', 'abc'), phase, answers: [['size']] });
    mockGo('/jeu/habitat?partie=libre');
    open();
    await press(first);
    await press(second);
    await press(first, true);
    expect(readRound('free', 'appareil', today)?.phase).toBe(phase);
  });

  it('le second toucher de « Voir le bilan » ne relance pas une partie', async () => {
    saveRound('daily', 'appareil', { ...newRound('daily', today), phase: 'repaired', answers: [['size']] });
    mockGo('/jeu/habitat?partie=jour');
    open();
    await press('Voir le bilan');
    await press('Faire une partie libre', true);
    expect(readRound('free', 'appareil', today)).toBeNull();
    await press('Faire une partie libre');
    expect(readRound('free', 'appareil', today)).not.toBeNull();
  });

  it('Entrée coche la ligne au lieu de valider une réponse incomplète', () => {
    mockGo('/jeu/habitat?partie=jour');
    open();
    const boxes = screen.getAllByRole('checkbox');
    fireEvent.click(boxes[0]);
    expect(fireEvent.keyDown(boxes[1], { key: 'Enter' })).toBe(false);
    expect(boxes[1]).toBeChecked();
    expect(screen.getByRole('button', { name: 'Valider' })).toBeInTheDocument();
  });

  it('quitter une partie ouverte depuis l’accueil revient en arrière, focus sur le titre', async () => {
    open();
    await press('Commencer');
    await press('Quitter');
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it('une page restée ouverte la nuit propose l’habitat du nouveau jour', () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 22, 23, 58), doNotFake: ['performance'] });
    try {
      const title = () => screen.getByRole('img', { name: /^Plan vu de dessus/ }).getAttribute('aria-label');
      open();
      const evening = title();
      jest.setSystemTime(new Date(2026, 11, 23, 9, 0));
      act(() => void document.dispatchEvent(new Event('visibilitychange')));
      expect(title()).not.toBe(evening);
    } finally {
      jest.useRealTimers();
    }
  });

  it('n’envoie rien sur le réseau', async () => {
    const fetch = jest.fn();
    const before = global.fetch;
    global.fetch = fetch;
    mockGo('/jeu/habitat?partie=jour');
    open();
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    await press('Valider');
    await press('Voir le bilan');
    expect(fetch).not.toHaveBeenCalled();
    global.fetch = before;
  });

  // L'encart isolé a laissé la place à la liste des trois autres jeux de l'accueil du quiz.
  it('l’entrée posée sur le quiz mène au jeu', () => {
    render(
      <NextIntlClientProvider locale="fr" messages={messages} timeZone="Europe/Paris">
        <OtherGames />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole('link', { name: /Qu’est-ce qui cloche \?/ })).toHaveAttribute('href', '/jeu/habitat');
    expect(screen.getByRole('link', { name: /Dangereux ou pas \?/ })).toHaveAttribute('href', '/jeu/dangers');
    expect(screen.getByRole('link', { name: /Qui suis-je \?/ })).toHaveAttribute('href', '/jeu/qui-suis-je');
  });
});

/** Tout ce que le jeu peut dire d'une espèce, dans la langue demandée. */
function Everything({ onText }: { onText: (text: string) => void }) {
  const text = useGameText();
  for (const id of GAME_SPECIES_IDS) {
    const right = rightState(id, 0);
    onText(text.name(id));
    for (const topic of topicsOf(right)) {
      onText(text.value(right, topic));
      onText(text.expected(right, topic));
    }
    for (const advice of GAME_ADVICE[id] ?? []) onText(text.why(id, advice));
    for (const proof of GAME_PROOFS[id]) {
      onText(text.why(id, proof));
      for (const topic of TOPICS.filter((t) => topicsOf(right).includes(t))) onText(text.value(withFault(right, proof, 0.6), topic));
    }
  }
  return null;
}

describe('textes dans les six langues', () => {
  it.each(Object.entries({ fr: messages, en, de, es, it: it_, pt }))('%s : chaque valeur, chaque raison et chaque sujet existe', (locale, all) => {
    const errors: string[] = [];
    const texts: string[] = [];
    render(
      <NextIntlClientProvider locale={locale} messages={all as typeof messages} timeZone="Europe/Paris" onError={(error) => errors.push(error.message)}>
        <Everything onText={(text) => texts.push(text)} />
      </NextIntlClientProvider>,
    );
    expect(errors).toEqual([]);
    expect(texts.length).toBeGreaterThan(1000);
    expect(texts.filter((text) => !text.trim() || /\b(undefined|NaN|null)\b|habitatGame|habitatStudio/.test(text))).toEqual([]);
    expect(TOPICS.filter((topic) => !(all as typeof messages).habitatGame.topics[topic])).toEqual([]);
  });
});
