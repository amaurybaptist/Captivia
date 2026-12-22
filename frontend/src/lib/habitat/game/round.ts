/** Déroulé d'une partie : chercher, valider, réparer, passer au suivant. Tout le reste se recalcule depuis la graine. */
import { buildRound, dailyScenario, isDay, judge, nextHint } from './scenario';
import { SCOPES, TOPICS, type Judgement, type Scenario, type Scope, type Topic } from './types';

export type RoundKind = 'daily' | 'free';
export type Phase = 'search' | 'answer' | 'repaired' | 'finished';

export interface GameRound {
  kind: RoundKind;
  /** Partie libre : tirage. Habitat du jour : la date, « 2026-12-22 ». */
  seed: string;
  scope: Scope;
  phase: Phase;
  /** Choix en cours, puis réponses validées, un tableau par habitat. */
  picks: Topic[];
  answers: Topic[][];
  /** Lignes éclairées par un indice dans l'habitat en cours, puis nombre d'indices de toute la partie. */
  hints: Topic[];
  hinted: number;
}

export const newRound = (kind: RoundKind, seed: string, scope: Scope = 'all'): GameRound => ({ kind, seed, scope, phase: 'search', picks: [], answers: [], hints: [], hinted: 0 });

export const scenariosOf = ({ kind, seed, scope }: Pick<GameRound, 'kind' | 'seed' | 'scope'>): Scenario[] => (kind === 'daily' ? [dailyScenario(seed)] : buildRound(seed, scope));

const DRAWS = 24;

/** Nouvelle partie libre : parmi quelques tirages, celui qui reprend le moins d'espèces de la partie d'avant. */
export function drawFreeRound(scope: Scope, previous: GameRound | null, draw: () => number = Math.random): GameRound {
  const before = new Set(previous ? scenariosOf(previous).map((scenario) => scenario.speciesId) : []);
  let best: { round: GameRound; again: number } | null = null;
  for (let i = 0; i < DRAWS; i += 1) {
    const round = newRound('free', Math.floor(draw() * 2 ** 48).toString(36), scope);
    const again = before.size ? scenariosOf(round).filter((scenario) => before.has(scenario.speciesId)).length : 0;
    if (!best || again < best.again) best = { round, again };
    if (again === 0) break;
  }
  return best!.round;
}

/** Rang de l'habitat affiché. */
export const indexOf = (round: GameRound) => (round.phase === 'search' ? round.answers.length : Math.max(0, round.answers.length - 1));

export type RoundAction = { type: 'toggle'; topic: Topic } | { type: 'check' } | { type: 'hint'; scenario: Scenario } | { type: 'repair' } | { type: 'compare' } | { type: 'next'; total: number };

export function reduceRound(round: GameRound, action: RoundAction): GameRound {
  switch (action.type) {
    case 'toggle': {
      if (round.phase !== 'search') return round;
      const { topic } = action;
      return { ...round, picks: round.picks.includes(topic) ? round.picks.filter((t) => t !== topic) : [...round.picks, topic] };
    }
    case 'check':
      return round.phase === 'search' && round.picks.length ? { ...round, phase: 'answer', answers: [...round.answers, round.picks], picks: [], hints: [] } : round;
    case 'hint': {
      const hint = round.phase === 'search' ? nextHint(action.scenario, round.picks, round.hints) : [];
      return hint.length ? { ...round, hints: [...round.hints, ...hint], hinted: round.hinted + 1 } : round;
    }
    case 'repair':
      return round.phase === 'answer' ? { ...round, phase: 'repaired' } : round;
    case 'compare':
      return round.phase === 'repaired' ? { ...round, phase: 'answer' } : round;
    case 'next':
      if (round.phase !== 'answer' && round.phase !== 'repaired') return round;
      return { ...round, phase: round.answers.length >= action.total ? 'finished' : 'search' };
  }
}

export interface Tally {
  found: number;
  total: number;
  wrong: number;
}

export function tallyOf(scenarios: readonly Scenario[], answers: readonly Topic[][]): Tally {
  return answers.reduce<Tally>(
    (sum, picks, i) => {
      const verdict: Judgement = judge(scenarios[i], picks);
      return { found: sum.found + verdict.found.length, total: sum.total + scenarios[i].faults.length, wrong: sum.wrong + verdict.wrong.length };
    },
    { found: 0, total: 0, wrong: 0 },
  );
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isTopics = (value: unknown): value is Topic[] => Array.isArray(value) && value.length <= TOPICS.length && value.every((topic) => TOPICS.includes(topic as Topic)) && new Set(value).size === value.length;

/** Relit une partie enregistrée. `null` si elle ne correspond plus à ce que les données fabriquent aujourd'hui. */
export function parseRound(value: unknown): GameRound | null {
  if (!isRecord(value)) return null;
  const { kind, seed, scope, phase, picks, answers, hints, hinted } = value;
  if (kind !== 'daily' && kind !== 'free') return null;
  if (typeof seed !== 'string' || !/^[a-z0-9-]{1,40}$/i.test(seed) || (kind === 'daily' && !isDay(seed))) return null;
  if (!SCOPES.includes(scope as Scope) || !isTopics(picks) || !isTopics(hints) || !Array.isArray(answers) || !answers.every(isTopics)) return null;
  if (phase !== 'search' && phase !== 'answer' && phase !== 'repaired' && phase !== 'finished') return null;
  if (typeof hinted !== 'number' || !Number.isInteger(hinted) || hinted < 0 || hinted > TOPICS.length * 5 || (hints.length > 0 && (hinted === 0 || phase !== 'search'))) return null;
  const round: GameRound = { kind, seed, scope: scope as Scope, phase, picks, answers: answers as Topic[][], hints, hinted };
  const scenarios = scenariosOf(round);
  if (phase === 'search' ? answers.length >= scenarios.length : answers.length === 0 || answers.length > scenarios.length || picks.length > 0) return null;
  if (phase === 'finished' && answers.length !== scenarios.length) return null;
  // Une source corrigée depuis peut changer l'habitat : la partie recommence plutôt que de juger de travers.
  const listed = round.answers.every((topics, i) => topics.length > 0 && topics.every((topic) => scenarios[i].rows.includes(topic)));
  return listed && [...picks, ...hints].every((topic) => scenarios[answers.length].rows.includes(topic)) ? round : null;
}
