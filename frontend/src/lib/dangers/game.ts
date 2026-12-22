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

/**
 * Cas écartés du jeu, à relire à chaque révision des données. La page des dangers les montre avec leurs
 * réserves ; une carte, elle, donne une réponse pour vraie.
 */
const SET_ASIDE: Partial<Record<DangerGroup, readonly string[]>> = {
  dog: [
    'lily', 'hoya', // L'ASPCA les dit non toxiques pour le chien, une autre source les signale.
    'citrus', // La source ne vise que l'écorce.
    'nutmeg', // Seulement à très forte dose, avec des signes graves : aucune des trois réponses ne le dit bien.
    'pumpkin', 'broccoli', 'sweet-potato', // Leur nom (« cuit pour le chien ») donne la réponse.
  ],
  cat: [
    'mistletoe', // La preuve parle d'animaux de compagnie, sans nommer le chat.
    'hoya', 'nutmeg', 'broccoli', // Comme pour le chien.
    'catnip', // Donnée aux chats comme jouet, et classée toxique par l'ASPCA.
    'raw-fish', // Une carence sur la durée, avec des signes graves : « limiter » serait trompeur.
  ],
  rabbit: [
    'chrysanthemum', 'weeping-fig', 'hoya', 'catnip', 'spider-plant', // Une seule liste, sans détail ou contredite ailleurs.
    'periwinkle', // La source parle de la pervenche des jardins, la fiche de celle de Madagascar.
    'grape-raisin', // Classé « prudence », alors que la source l'admet en très petite quantité.
    'alcohol', 'caffeine', 'salt', // La source les exclut sans dire à quel point : « limiter » serait trompeur.
    'sweet-potato', // « Cuite pour le chien ».
  ],
  horse: [
    'raw-green-potato', // « Can be toxic », sans plus.
    'salt', // Un excès est dangereux, mais la pierre à sel fait partie de sa ration.
  ],
  bird: ['sage', 'burros-tail', 'american-mistletoe'], // Une seule liste, au niveau du genre ou de l'ordre.
};

export type GameCard = SettledDanger & { level: GameLevel };

/** « À éviter ou limiter » n'a de sens que pour ce qui se mange : on ne limite ni un médicament ni un désinfectant. */
const canBeLimited = ({ item }: SettledDanger): boolean => item.kinds.some((kind) => kind === 'food' || kind === 'plant');

export function gameCards(group: DangerGroup): GameCard[] {
  return settledDangers(group).filter(
    (entry): entry is GameCard =>
      entry.level !== 'safe' &&
      (entry.level !== 'caution' || canBeLimited(entry)) &&
      !SET_ASIDE[group]?.includes(entry.item.id) &&
      !(group === 'reptile' && EXTRAPOLATED.test(entry.source)),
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

/**
 * `careful` : « dangereux » pour un cas « à éviter ou limiter ». La limite entre les deux est notre lecture,
 * beaucoup de sources disent seulement « toxique » : la prudence n'est jamais comptée comme une erreur.
 * `over` : inquiétude pour un aliment admis ; `under` : moins prudent que la source, à retenir en premier.
 */
export type Verdict = 'right' | 'careful' | 'over' | 'under';

export function judge(truth: GameLevel, answer: GameLevel): Verdict {
  if (answer === truth) return 'right';
  if (truth === 'safe_small') return 'over';
  return answer === 'dangerous' ? 'careful' : 'under';
}

export const isGood = (verdict: Verdict): boolean => verdict === 'right' || verdict === 'careful';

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
