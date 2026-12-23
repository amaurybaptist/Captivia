/** Ce que le quiz garde sur l'appareil, séparé par compte : partie en cours, records, questions déjà vues. */
import type { Round } from './session';
import { COMPANIONS, DIFFICULTIES, PACES, THEMES, type QuizSettings } from './types';

const PREFIX = 'captivia:quiz';
const key = (kind: 'round' | 'records' | 'seen' | 'settings', owner: string) => `${PREFIX}:${kind}:v1:${owner}`;
/** Au-delà, une partie laissée en plan n'est plus proposée. */
const ROUND_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

/** Stockage refusé ou plein : la partie continue en mémoire, jusqu'à la fermeture de la page. */
const memory = new Map<string, unknown>();

function read(name: string): unknown {
  if (memory.has(name)) return memory.get(name);
  try {
    return JSON.parse(localStorage.getItem(name) ?? 'null');
  } catch {
    return null;
  }
}

/** `dropStale` : si l'écriture échoue, l'ancienne valeur disparaît au lieu de ressortir au prochain chargement. */
function write(name: string, value: unknown, dropStale = false): void {
  try {
    if (value === null) localStorage.removeItem(name);
    else localStorage.setItem(name, JSON.stringify(value));
    memory.delete(name);
  } catch {
    memory.set(name, value);
    if (!dropStale) return;
    try {
      localStorage.removeItem(name);
    } catch {
      // Stockage refusé : rien n'y est.
    }
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isRank = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 3;

function parseSettings(value: unknown): QuizSettings | null {
  if (!isRecord(value)) return null;
  const { game, theme, difficulty, pace } = value;
  const valid =
    (game === 'questions' || game === 'photos') &&
    (theme === 'all' || theme === COMPANIONS || THEMES.includes(theme as never)) &&
    DIFFICULTIES.includes(difficulty as never) &&
    PACES.includes(pace as never);
  return valid ? ({ game, theme, difficulty, pace } as QuizSettings) : null;
}

function parseRound(value: unknown): Round | null {
  if (!isRecord(value)) return null;
  const settings = parseSettings(value.settings);
  const { items, answers, phase, remainingMs, practice } = value;
  const timedOut = value.timedOut === true;
  if (!settings || !Array.isArray(items) || !items.length || !Array.isArray(answers) || !answers.every(isRank)) return null;
  const itemsValid = items.every(
    (item) => isRecord(item) && typeof item.id === 'string' && Array.isArray(item.order) && [...item.order].sort().join() === '0,1,2,3',
  );
  const timed = settings.pace !== 'free';
  const complete = answers.length === items.length;
  const phaseValid =
    phase === 'finished' ? complete || timedOut : phase === 'feedback' ? answers.length > 0 : (phase === 'question' || phase === 'paused') && !complete;
  if (!itemsValid || !phaseValid || answers.length > items.length) return null;
  if (timed ? typeof remainingMs !== 'number' || remainingMs < 0 : remainingMs !== null) return null;
  return { settings, items, answers, phase, remainingMs, ...(timedOut ? { timedOut } : {}), ...(practice === true ? { practice } : {}) } as Round;
}

/** Une partie chronométrée se retrouve toujours en pause : le temps ne court pas avant que le joueur soit là. */
export function readRound(owner: string, now = Date.now()): Round | null {
  const stored = read(key('round', owner));
  if (!isRecord(stored) || typeof stored.savedAt !== 'number' || now - stored.savedAt > ROUND_LIFETIME_MS) return null;
  const round = parseRound(stored.round);
  return round?.phase === 'question' && round.remainingMs !== null ? { ...round, phase: 'paused' } : round;
}

/** Une partie terminée reste lisible : ouvrir la fiche d'un animal puis revenir retrouve son résultat. */
export function saveRound(owner: string, round: Round | null, now = Date.now()): void {
  write(key('round', owner), round ? { savedAt: now, round } : null, true);
}

export const readSettings = (owner: string): QuizSettings | null => parseSettings(read(key('settings', owner)));
export const saveSettings = (owner: string, settings: QuizSettings): void => write(key('settings', owner), settings);

const recordId = ({ game, theme, difficulty, pace }: QuizSettings) => [game, game === 'photos' ? 'all' : theme, difficulty, pace].join(':');

export function readBest(owner: string, settings: QuizSettings): number | null {
  const records = read(key('records', owner));
  const best = isRecord(records) ? records[recordId(settings)] : null;
  return typeof best === 'number' && Number.isInteger(best) && best >= 0 ? best : null;
}

/** Enregistre le score s'il est le meilleur ; `previous` sert à annoncer un nouveau record. */
export function saveBest(owner: string, settings: QuizSettings, score: number): { best: number; previous: number | null } {
  const previous = readBest(owner, settings);
  const best = Math.max(previous ?? 0, score);
  const records = read(key('records', owner));
  write(key('records', owner), { ...(isRecord(records) ? records : {}), [recordId(settings)]: best });
  return { best, previous };
}

export function readSeen(owner: string): Set<string> {
  const seen = read(key('seen', owner));
  return new Set(Array.isArray(seen) ? seen.filter((id): id is string => typeof id === 'string') : []);
}

/** `pool` : quand tout un niveau a été vu, il recommence à zéro. */
export function markSeen(owner: string, ids: readonly string[], pool: readonly string[]): void {
  const seen = readSeen(owner);
  ids.forEach((id) => seen.add(id));
  if (pool.every((id) => seen.has(id))) pool.forEach((id) => seen.delete(id));
  write(key('seen', owner), [...seen]);
}

/** Records des premières versions : parties de 20 questions, plus comparables. */
export function dropLegacyRecords(): void {
  try {
    const names = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index) ?? '');
    for (const name of names) if (/^captivia\.(photo)?quiz\./.test(name)) localStorage.removeItem(name);
  } catch {
    // Stockage indisponible : rien à nettoyer.
  }
}
