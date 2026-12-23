/**
 * Ce que le jeu garde sur l'appareil, séparé par compte : la partie libre en cours et l'habitat du
 * jour. Rien n'est envoyé.
 */
import gameData from '@/content/habitat/game.json';
import { randomOf } from './scenario';
import { parseRound, type GameRound, type RoundKind } from './round';

const key = (kind: RoundKind, owner: string) => `captivia:habitat-game:${kind}:v1:${owner}`;

/** Empreinte des erreurs publiées : si elles changent, la partie recommence plutôt que d'être rejugée autrement. */
const DATA_MARK = randomOf(JSON.stringify(gameData))().toString(36).slice(2, 10);

/** Stockage refusé ou plein : la partie continue en mémoire, jusqu'à la fermeture de la page. */
const memory = new Map<string, string>();

export function readRound(kind: RoundKind, owner: string, today: string): GameRound | null {
  const name = key(kind, owner);
  try {
    const saved = JSON.parse(memory.get(name) ?? localStorage.getItem(name) ?? 'null') as { data?: unknown; round?: unknown } | null;
    if (saved?.data !== DATA_MARK) return null;
    const round = parseRound(saved.round);
    if (round?.kind !== kind) return null;
    return kind === 'daily' && round.seed !== today ? null : round;
  } catch {
    return null;
  }
}

export function saveRound(kind: RoundKind, owner: string, round: GameRound | null): void {
  const name = key(kind, owner);
  const text = round ? JSON.stringify({ data: DATA_MARK, round }) : null;
  try {
    if (text === null) localStorage.removeItem(name);
    else localStorage.setItem(name, text);
    memory.delete(name);
  } catch {
    if (text === null) memory.delete(name);
    else memory.set(name, text);
  }
}
