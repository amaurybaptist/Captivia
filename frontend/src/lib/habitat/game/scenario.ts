/**
 * Fabrique les habitats du jeu. La même graine donne toujours la même partie : elle se reprend après
 * un rechargement sans enregistrer autre chose que la graine, et l'habitat du jour est le même partout.
 */
import { GAME_ADVICE, GAME_PROOFS, GAME_SPECIES_IDS, RIGHT_CHOICES, rightState, speciesOf, topicsOf, withFault } from './state';
import { FAULT_KIND, FAULT_TOPIC, TOPICS, type Fault, type FaultKind, type HabitatState, type Judgement, type Scenario, type Scope, type Topic } from './types';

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
  /** Nature voulue de chaque erreur ; à défaut, une autre erreur prouvée la remplace. */
  faults: readonly (FaultKind | 'any')[];
  rows: number;
  announced: boolean;
}

/** On commence par ce qui se voit, puis viennent les relevés, puis ce qu'il faut savoir de l'espèce. */
export const LEVELS: readonly Difficulty[] = [
  { faults: ['seen'], rows: 5, announced: true },
  { faults: ['seen', 'read'], rows: 6, announced: true },
  { faults: ['read', 'known'], rows: 6, announced: true },
  { faults: ['known', 'read', 'seen'], rows: 7, announced: false },
  { faults: ['known', 'known', 'read', 'any'], rows: 8, announced: false },
];
export const MOST_FAULTS = Math.max(...LEVELS.map((level) => level.faults.length));

/** `seen` : sujets déjà en faute plus tôt dans la partie, choisis en dernier pour varier. */
export function buildScenario(speciesId: string, seed: string, level: Difficulty, seen: ReadonlySet<Topic> = new Set()): Scenario {
  const random = randomOf(`${seed}:${speciesId}`);
  const right = rightState(speciesId, Math.floor(random() * 4));
  const proofs = shuffled(GAME_PROOFS[speciesId], random).sort((a, b) => Number(seen.has(FAULT_TOPIC[a.fault])) - Number(seen.has(FAULT_TOPIC[b.fault])));
  const chosen = new Map<Topic, Fault>();
  for (const kind of level.faults) {
    const free = proofs.filter((proof) => !chosen.has(FAULT_TOPIC[proof.fault]));
    const ofKind = (wanted: FaultKind) => free.find((entry) => FAULT_KIND[entry.fault] === wanted);
    // À défaut, un relevé : il se lit sans connaître l'espèce.
    const proof = kind === 'any' ? free[0] : (ofKind(kind) ?? ofKind('read') ?? free[0]);
    if (proof) chosen.set(FAULT_TOPIC[proof.fault], { topic: FAULT_TOPIC[proof.fault], code: proof.fault, proof, pick: random() });
  }
  const faults = TOPICS.flatMap((topic) => chosen.get(topic) ?? []);
  // Une cuve se juge pour un nombre d'animaux : avec des animaux en trop, « La taille » n'est plus donnée pour correcte.
  const doubtful: Topic[] = [...(RIGHT_CHOICES[speciesId]?.contested ?? []), ...(chosen.get('company')?.code === 'company_many' ? (['size'] as const) : [])];
  const others = shuffled(topicsOf(right).filter((topic) => !chosen.has(topic) && !doubtful.includes(topic)), random).slice(0, Math.max(1, level.rows - faults.length));
  const advice = shuffled((GAME_ADVICE[speciesId] ?? []).filter((entry) => !chosen.has(entry.topic)), random)[0] ?? null;
  return {
    speciesId,
    found: withFaults(right, faults),
    right,
    faults,
    rows: TOPICS.filter((topic) => chosen.has(topic) || others.includes(topic)),
    announced: level.announced,
    advice,
  };
}

const withFaults = (right: HabitatState, faults: readonly Fault[]) => faults.reduce((state, { proof, pick }) => withFault(state, proof, pick), right);

/** L'habitat une fois les `count` premières erreurs réparées, dans l'ordre de la liste. */
export const repairedState = ({ right, faults }: Scenario, count: number): HabitatState => (count >= faults.length ? right : withFaults(right, faults.slice(count)));

const isWater = (speciesId: string) => ['freshwater', 'marine', 'paludarium'].includes(speciesOf(speciesId).layout);
const inScope = (scope: Scope) => (speciesId: string) => scope === 'all' || (scope === 'water') === isWater(speciesId);

/** Cinq espèces différentes ; en partie « tous les milieux », l'eau et la terre alternent. */
export function buildRound(seed: string, scope: Scope): Scenario[] {
  const random = randomOf(`${seed}:${scope}`);
  const pool = shuffled(GAME_SPECIES_IDS.filter(inScope(scope)), random);
  const waterFirst = random() < 0.5;
  const picked: string[] = Array.from({ length: LEVELS.length }, () => '');
  // Le dernier habitat d'abord : il lui faut une espèce avec assez de sujets d'erreur. Le premier, lui, commence par une erreur qui se voit.
  for (let i = LEVELS.length - 1; i >= 0; i -= 1) {
    const enough = pool.filter((id) => !picked.includes(id) && faultTopics(id).length >= LEVELS[i].faults.length && (i > 0 || GAME_PROOFS[id].some(({ fault }) => FAULT_KIND[fault] === LEVELS[0].faults[0])));
    picked[i] = enough.find((id) => scope !== 'all' || isWater(id) === ((i % 2 === 0) === waterFirst)) ?? enough[0];
  }
  const seen = new Set<Topic>();
  return picked.map((speciesId, i) => {
    const scenario = buildScenario(speciesId, `${seed}:${i}`, LEVELS[i], seen);
    scenario.faults.forEach((fault) => seen.add(fault.topic));
    return scenario;
  });
}

/**
 * Un indice : deux lignes à comparer avec ce que demande l'espèce, dont une seule ne va pas.
 * Vide quand il ne reste plus rien à désigner.
 */
export function nextHint({ faults, rows, found }: Scenario, picks: readonly Topic[], given: readonly Topic[]): Topic[] {
  const wrong = faults.map((fault) => fault.topic);
  const open = wrong.filter((topic) => !given.includes(topic));
  const target = open.find((topic) => !picks.includes(topic)) ?? open[0];
  if (!target) return [];
  const random = randomOf(`indice:${found.speciesId}:${found.variant}:${target}`);
  const decoy = shuffled(rows.filter((topic) => !wrong.includes(topic) && !given.includes(topic)), random)[0];
  return rows.filter((topic) => topic === target || topic === decoy);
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
  return buildScenario(order[number - cycle * count], `day:${day}`, { faults: random() < 0.5 ? ['seen', 'read'] : ['seen', 'read', 'known'], rows: 7, announced: true });
}

export function judge(scenario: Scenario, picks: readonly Topic[]): Judgement {
  const wanted = scenario.faults.map((fault) => fault.topic);
  return {
    found: wanted.filter((topic) => picks.includes(topic)),
    missed: wanted.filter((topic) => !picks.includes(topic)),
    wrong: scenario.rows.filter((topic) => picks.includes(topic) && !wanted.includes(topic)),
  };
}
