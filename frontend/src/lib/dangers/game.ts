/**
 * « Dangereux ou pas ? » : les cartes d'un groupe, leur tirage et la partie gardée sur l'appareil.
 * Seuls les cas établis sont joués : ce qui se discute reste sur la page des dangers, avec ses réserves.
 */
import { drawOrder, seededRandom } from '@/lib/quiz/draw';
import { DANGER_ITEMS, settledDangers, type SettledDanger } from './data';
import { DANGER_GROUPS, isDangerGroup, type DangerGroup } from './groups';

/** Les trois réponses, de la plus grave à la moins grave. « Sans danger selon la source » n'en est pas une. */
export const GAME_LEVELS = ['dangerous', 'caution', 'safe_small'] as const;
export type GameLevel = (typeof GAME_LEVELS)[number];

export const DECK_SIZE = 10;

/** Listes reptiles extrapolées de l'humain et du bétail : affichées sur la page, jamais jouées. */
const EXTRAPOLATED = /anapsid\.org|britishcheloniagroup|tortoisetrust/;

/** Réserves de relecture que les données ne marquent pas comme désaccords : preuve faible ou isolée. */
const DOUBTED: Partial<Record<DangerGroup, readonly string[]>> = {
  cat: ['mistletoe'],
  horse: ['raw-green-potato'],
  rabbit: ['chrysanthemum', 'weeping-fig'],
};

export type GameCard = SettledDanger & { level: GameLevel };

export function gameCards(group: DangerGroup): GameCard[] {
  return settledDangers(group).filter(
    (entry): entry is GameCard =>
      entry.level !== 'safe' && !DOUBTED[group]?.includes(entry.item.id) && !(group === 'reptile' && EXTRAPOLATED.test(entry.source)),
  );
}

/** Une réponse qui ne revient pas à dire « dangereux » à chaque carte : deux niveaux au moins, bien fournis. */
export function gameLevels(cards: readonly GameCard[]): GameLevel[] {
  return GAME_LEVELS.filter((level) => cards.some((card) => card.level === level));
}

export function isPlayable(group: DangerGroup): boolean {
  const cards = gameCards(group);
  return cards.length >= DECK_SIZE && GAME_LEVELS.filter((level) => cards.filter((card) => card.level === level).length >= 2).length >= 2;
}

export const PLAYABLE_GROUPS: readonly DangerGroup[] = DANGER_GROUPS.filter(isPlayable);

/** Parts de chaque réponse dans une partie ; ce qu'un niveau n'a pas revient aux autres. */
const SHARES: Record<GameLevel, number> = { dangerous: 4, caution: 3, safe_small: 3 };

/** Dix identifiants, les cartes pas encore vues d'abord, les rubriques alternées dans chaque niveau. */
export function drawDeck(group: DangerGroup, seed: string, seen: ReadonlySet<string> = new Set()): string[] {
  const random = seededRandom(seed);
  const cards = gameCards(group);
  const piles = gameLevels(cards).map((level) => {
    const pile = drawOrder(cards.filter((card) => card.level === level), random, (card) => card.item.kinds[0]);
    return { level, pile: pile.sort((a, b) => Number(seen.has(a.item.id)) - Number(seen.has(b.item.id))), take: 0 };
  });
  let left = Math.min(DECK_SIZE, cards.length);
  for (const entry of piles) {
    entry.take = Math.min(SHARES[entry.level], entry.pile.length, left);
    left -= entry.take;
  }
  while (left > 0) {
    const entry = piles.find(({ pile, take }) => take < pile.length);
    if (!entry) break;
    entry.take += 1;
    left -= 1;
  }
  return drawOrder(piles.flatMap(({ pile, take }) => pile.slice(0, take)), random).map((card) => card.item.id);
}

/** `over` : réponse plus prudente que la source ; `under` : moins prudente, à retenir en premier. */
export type Verdict = 'right' | 'over' | 'under';

export function judge(truth: GameLevel, answer: GameLevel): Verdict {
  const gap = GAME_LEVELS.indexOf(answer) - GAME_LEVELS.indexOf(truth);
  return gap === 0 ? 'right' : gap < 0 ? 'over' : 'under';
}

export interface DeckRound {
  group: DangerGroup;
  /** Animal de la personne pour qui l'on joue ; `null` : un groupe choisi à la main. */
  animal: string | null;
  ids: string[];
  answers: GameLevel[];
  /** La carte répondue en dernier montre encore sa correction. */
  feedback: boolean;
}

export const isOver = (round: DeckRound): boolean => !round.feedback && round.answers.length === round.ids.length;

const roundKey = (owner: string) => `captivia:danger-game:round:v1:${owner}`;
const seenKey = (owner: string) => `captivia:danger-game:seen:v1:${owner}`;

/** Stockage refusé : la partie tient jusqu'à la fermeture de la page. */
const memory = new Map<string, string>();

function read(key: string): unknown {
  try {
    return JSON.parse(memory.get(key) ?? localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  const text = JSON.stringify(value);
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, text);
    memory.delete(key);
  } catch {
    memory.set(key, text);
  }
}

/** Une partie dont une carte n'est plus établie recommence : on ne la rejuge pas autrement. */
export function readDeck(owner: string): DeckRound | null {
  const saved = read(roundKey(owner)) as Partial<DeckRound> | null;
  if (!saved || !isDangerGroup(saved.group) || !Array.isArray(saved.ids) || !Array.isArray(saved.answers)) return null;
  const known = new Set(gameCards(saved.group).map((card) => card.item.id));
  const { ids, answers, feedback } = saved;
  if (!ids.length || !ids.every((id) => known.has(id)) || answers.length > ids.length) return null;
  if (!answers.every((answer) => GAME_LEVELS.includes(answer)) || (feedback === true && !answers.length)) return null;
  return { group: saved.group, animal: typeof saved.animal === 'string' ? saved.animal : null, ids, answers, feedback: feedback === true };
}

export const saveDeck = (owner: string, round: DeckRound | null): void => write(roundKey(owner), round);

export function readSeenCards(owner: string): Set<string> {
  const seen = read(seenKey(owner));
  return new Set(Array.isArray(seen) ? seen.filter((id): id is string => typeof id === 'string') : []);
}

/** Les quarante dernières suffisent à ne pas revoir tout de suite les mêmes cartes. */
export function markSeenCards(owner: string, ids: readonly string[]): void {
  write(seenKey(owner), [...[...readSeenCards(owner)].filter((id) => !ids.includes(id)), ...ids].slice(-40));
}

export const itemOf = (id: string) => DANGER_ITEMS.find((item) => item.id === id);
