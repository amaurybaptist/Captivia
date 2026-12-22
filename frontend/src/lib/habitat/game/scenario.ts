/**
 * Fabrique les habitats du jeu. La même graine donne toujours la même partie : elle se reprend après
 * un rechargement sans enregistrer autre chose que la graine, et l'habitat du jour est le même partout.
 */
import { GAME_PROOFS, GAME_SPECIES_IDS, rightState, speciesOf, topicsOf, withFault } from './state';
import { FAULT_TOPIC, TOPICS, type Judgement, type Proof, type Scenario, type Scope, type Topic } from './types';

/** Suite de nombres entre 0 et 1, entièrement fixée par le texte donné. */
export function randomOf(text: string): () => number {
  let state = 2166136261;
  for (let i = 0; i < text.length; i += 1) state = Math.imul(state ^ text.charCodeAt(i), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const faultTopics = (speciesId: string): Topic[] => [...new Set(GAME_PROOFS[speciesId].map((proof) => FAULT_TOPIC[proof.fault]))];

interface Difficulty {
  faults: number;
  rows: number;
  announced: boolean;
}

/** Cinq habitats, de une à quatre erreurs ; leur nombre est annoncé pour les trois premiers. */
export const LEVELS: readonly Difficulty[] = [
  { faults: 1, rows: 5, announced: true },
  { faults: 2, rows: 6, announced: true },
  { faults: 2, rows: 6, announced: true },
  { faults: 3, rows: 7, announced: false },
  { faults: 4, rows: 8, announced: false },
];
export const MOST_FAULTS = Math.max(...LEVELS.map((level) => level.faults));

export function buildScenario(speciesId: string, seed: string, level: Difficulty): Scenario {
  const random = randomOf(`${seed}:${speciesId}`);
  const right = rightState(speciesId, Math.floor(random() * 4));
  const chosen = shuffled(faultTopics(speciesId), random).slice(0, level.faults);
  let found = right;
  const faults = TOPICS.filter((topic) => chosen.includes(topic)).map((topic) => {
    const options = GAME_PROOFS[speciesId].filter((proof) => FAULT_TOPIC[proof.fault] === topic);
    const proof: Proof = options[Math.floor(random() * options.length)];
    found = withFault(found, proof, random());
    return { topic, code: proof.fault, proof };
  });
  const others = shuffled(topicsOf(right).filter((topic) => !chosen.includes(topic)), random).slice(0, Math.max(0, level.rows - faults.length));
  return { speciesId, found, right, faults, rows: TOPICS.filter((topic) => chosen.includes(topic) || others.includes(topic)), announced: level.announced };
}

const isWater = (speciesId: string) => ['freshwater', 'marine', 'paludarium'].includes(speciesOf(speciesId).layout);
const inScope = (scope: Scope) => (speciesId: string) => scope === 'all' || (scope === 'water') === isWater(speciesId);

/** Cinq espèces différentes ; en partie « tous les milieux », l'eau et la terre alternent. */
export function buildRound(seed: string, scope: Scope): Scenario[] {
  const random = randomOf(`${seed}:${scope}`);
  const pool = shuffled(GAME_SPECIES_IDS.filter(inScope(scope)), random);
  const waterFirst = random() < 0.5;
  const picked: string[] = Array.from({ length: LEVELS.length }, () => '');
  // Le dernier habitat d'abord : il lui faut une espèce avec assez de sujets d'erreur.
  for (let i = LEVELS.length - 1; i >= 0; i -= 1) {
    const enough = pool.filter((id) => !picked.includes(id) && faultTopics(id).length >= LEVELS[i].faults);
    picked[i] = enough.find((id) => scope !== 'all' || isWater(id) === ((i % 2 === 0) === waterFirst)) ?? enough[0];
  }
  return picked.map((speciesId, i) => buildScenario(speciesId, `${seed}:${i}`, LEVELS[i]));
}

/** Jour civil de l'appareil, « 2026-12-22 » : à la même date, le même habitat pour tout le monde. */
export function dayOf(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
export const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

/** Habitat du jour : chaque espèce revient une fois par cycle, dans un ordre propre à ce cycle. */
export function dailyScenario(day: string): Scenario {
  const count = GAME_SPECIES_IDS.length;
  const number = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  const cycle = Math.floor(number / count);
  const order = shuffled(GAME_SPECIES_IDS, randomOf(`cycle:${cycle}`));
  // Jamais la même espèce deux jours de suite au passage d'un cycle à l'autre.
  const before = shuffled(GAME_SPECIES_IDS, randomOf(`cycle:${cycle - 1}`));
  if (order[0] === before[count - 1]) [order[0], order[1]] = [order[1], order[0]];
  const random = randomOf(`day:${day}`);
  return buildScenario(order[number - cycle * count], `day:${day}`, { faults: random() < 0.5 ? 2 : 3, rows: 7, announced: true });
}

export function judge(scenario: Scenario, picks: readonly Topic[]): Judgement {
  const wanted = scenario.faults.map((fault) => fault.topic);
  return {
    found: wanted.filter((topic) => picks.includes(topic)),
    missed: wanted.filter((topic) => !picks.includes(topic)),
    wrong: scenario.rows.filter((topic) => picks.includes(topic) && !wanted.includes(topic)),
  };
}
