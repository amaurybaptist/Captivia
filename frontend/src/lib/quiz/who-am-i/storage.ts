/** « Qui suis-je ? » sur l'appareil, par compte : l'énigme du jour et la partie libre. Rien n'est envoyé. */
import { TOTAL_CLUES, type Round } from './engine';

export type Mode = 'daily' | 'free';

export interface Saved {
  round: Round;
  /** Jour de l'énigme quotidienne. */
  date?: string;
  /** Dernières énigmes libres, pour ne pas les revoir tout de suite. */
  recent?: string[];
}

const RECENT = 30;
const key = (mode: Mode, owner: string) => `captivia:who-am-i:${mode}:v1:${owner}`;

/** Stockage refusé : la partie tient jusqu'à la fermeture de la page. */
const memory = new Map<string, string>();

function parseRound(value: unknown): Round | null {
  const round = value as Partial<Round> | null;
  if (!round || typeof round.riddleId !== 'string' || !Array.isArray(round.guesses)) return null;
  const { revealed, status, total } = round;
  if (!Number.isInteger(revealed) || revealed! < 1 || revealed! > TOTAL_CLUES) return null;
  if (status !== 'playing' && status !== 'found' && status !== 'lost') return null;
  if (!round.guesses.every((guess) => typeof guess?.text === 'string' && typeof guess.verdict === 'string')) return null;
  return { riddleId: round.riddleId, revealed: revealed!, guesses: round.guesses, status, ...(Number.isInteger(total) ? { total } : {}) };
}

export function readRiddleRound(mode: Mode, owner: string, today?: string): Saved | null {
  const name = key(mode, owner);
  try {
    const saved = JSON.parse(memory.get(name) ?? localStorage.getItem(name) ?? 'null') as Saved | null;
    const round = parseRound(saved?.round);
    if (!round || (mode === 'daily' && saved!.date !== today)) return null;
    const recent = Array.isArray(saved!.recent) ? saved!.recent.filter((id) => typeof id === 'string') : [];
    return mode === 'daily' ? { round, date: saved!.date } : { round, recent };
  } catch {
    return null;
  }
}

export function saveRiddleRound(mode: Mode, owner: string, saved: Saved): void {
  const name = key(mode, owner);
  const text = JSON.stringify(saved.recent ? { ...saved, recent: saved.recent.slice(-RECENT) } : saved);
  try {
    localStorage.setItem(name, text);
    memory.delete(name);
  } catch {
    memory.set(name, text);
  }
}
