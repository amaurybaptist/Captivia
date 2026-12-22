/**
 * Garde-fous du jeu « Qu'est-ce qui cloche ? » : une erreur est toujours prouvée, tout le reste est
 * conforme. `isRight` relit les données brutes sans passer par le code qui fabrique les habitats.
 */
import { execFileSync } from 'child_process';
import path from 'path';
import rawSpecies from '@/content/habitat/species.json';
import sources from '../../../../../../docs/HABITAT-SOURCES.json';
import { meetsReference } from '../../studio/sizing';
import type { HabitatSpecies } from '../../studio/types';
import planned from '../../../../../../docs/HABITAT-JEU.json';
import { LEVELS, buildRound, buildScenario, dailyScenario, dayOf, judge, nextHint, repairedState } from '../scenario';
import { GAME_ADVICE, GAME_PROOFS, GAME_SPECIES_IDS, RIGHT_CHOICES, minimumFor, humidityRange, wholeGrounds, anchorOf, rightState, sceneOf, sheltersIn, topicOfItem, topicsOf, withFault } from '../state';
import { FAULT_KIND, FAULT_TOPIC, SCOPES, TOPICS, type HabitatState, type Topic } from '../types';

const SPECIES = new Map((rawSpecies as unknown as HabitatSpecies[]).map((s) => [s.id, s]));
const required = (s: HabitatSpecies, code: string) => s.furnishings.some((f) => f.code === code && f.required);
const inside = (value: number, min: number | null | undefined, max: number | null | undefined) => (min == null || value >= min) && (max == null || value <= max);

/** Le sujet est-il conforme aux données publiées ? Vrai aussi quand l'habitat ne dit rien de ce sujet. */
function isRight(state: HabitatState, topic: Topic): boolean {
  const s = SPECIES.get(state.speciesId)!;
  const { air, water } = s;
  // Les sources citées se contredisent sur ce sujet : le jeu ne l'affiche pas et n'en juge pas.
  if (RIGHT_CHOICES[s.id]?.unjudged?.includes(topic)) return !topicsOf(state).includes(topic);
  const scene = sceneOf(state);
  const has = (code: string) => scene.items.some((item) => item.code === code);
  const solitary = s.social?.mode === 'solitary' || s.cohabitation?.mode === 'alone';
  switch (topic) {
    case 'size':
      if (s.minimum === null) return true;
      if (!meetsReference(state.dimensions, s.minimum)) return false;
      // Plus d'animaux que n'en prévoit le minimum : la place en plus que publie la source doit y être.
      if (s.minimum.litres && s.extraPerAnimal?.litres && (state.company ?? 1) > s.minimum.forCount) {
        const { width, depth, height } = state.dimensions;
        return (width * depth * height) / 1000 >= s.minimum.litres + s.extraPerAnimal.litres * (state.company! - s.minimum.forCount);
      }
      return true;
    case 'ground':
      return s.substrate.types.includes(state.ground.type) && !s.substrate.avoid.includes(state.ground.type) && (s.substrate.depthMinCm === null || (state.ground.depthCm ?? 0) >= s.substrate.depthMinCm);
    case 'shelter':
      return ['hide_warm', 'hide_cool', 'hide_humid', 'cork_bark', 'caves'].every((code) => !required(s, code) || has(code) || (code === 'caves' && has('live_rock'))) && (!required(s, 'vertical_cover') || has('vertical_cover') || has('live_plants')) && (!required(s, 'live_plants') || has('live_plants'));
    case 'branches':
      return !required(s, 'climbing_branches') || has('climbing_branches');
    case 'wheel':
      return !required(s, 'wheel') || (state.wheelCm ?? 0) >= (GAME_PROOFS[s.id].find((p) => p.fault === 'wheel_small')?.atLeast ?? 0);
    case 'nest':
      return !required(s, 'nest_box') || has('nest_box');
    case 'platform':
      return !required(s, 'basking_platform') || s.layout === 'arboreal' || has('basking_platform');
    case 'dish':
      return !required(s, 'water_dish') || has('water_dish');
    case 'heat':
      return (state.basking === null || (state.basking >= air!.baskingMin! && state.basking <= air!.baskingMax!)) && (state.cool === null || inside(state.cool, air!.coolMin, air!.coolMax));
    case 'air':
      return state.air === null || inside(state.air, air!.warmMin, air!.warmMax);
    case 'water':
      return state.waterTemp === null || (inside(state.waterTemp, water!.tempMin, water!.tempMax) && (water!.heater !== 'required' || (state.heater === true && has('heater'))));
    case 'ph':
      return state.ph === null || inside(state.ph, water!.phMin, water!.phMax);
    case 'salinity':
      return state.salinity === null || inside(state.salinity, water!.salinityMin, water!.salinityMax);
    case 'humidity':
      return state.humidity === null || inside(state.humidity, air!.humidityMin, air!.humidityMax);
    case 'uvb':
      return air?.uvb !== 'required' || (state.uvb === true && has('uvb'));
    case 'flow':
      return state.flow !== 'strong' || (water?.flow !== 'low' && water?.flow !== 'still');
    case 'lid':
      return state.lid === null || state.lid === 'closed';
    case 'company': {
      const n = state.company ?? 1;
      if (solitary) return n === 1;
      if (s.social?.mode === 'pair') return n === 2;
      return n >= (s.social?.groupMin ?? 1);
    }
  }
}

const seeds = Array.from({ length: 150 }, (_, i) => `graine-${i}`);

describe('erreurs prouvées', () => {
  it('game.json et les données de l’atelier sont à jour avec leurs sources', () => {
    expect(() => execFileSync('node', [path.join(__dirname, '../../../../../scripts/build-habitat-data.mjs'), '--check'], { stdio: 'pipe' })).not.toThrow();
  });

  it('les 27 espèces de l’atelier sont jouables', () => {
    expect([...GAME_SPECIES_IDS].sort()).toEqual([...SPECIES.keys()].sort());
  });

  it('chaque erreur renvoie à une page citée pour cette espèce', () => {
    for (const entry of sources.species) {
      const text = JSON.stringify(entry);
      for (const proof of GAME_PROOFS[entry.id]) {
        expect(proof.source).toMatch(/^https:\/\//);
        expect(text).toContain(JSON.stringify(proof.source));
      }
    }
  });

  it.each([...SPECIES.keys()])('%s : chaque erreur contredit les données, et elle seule', (id) => {
    for (const proof of GAME_PROOFS[id]) {
      for (const variant of [0, 1]) {
        for (const pick of [0, 0.4, 0.99]) {
          const right = rightState(id, variant);
          const state = withFault(right, proof, pick);
          const topic = FAULT_TOPIC[proof.fault];
          const label = `${id} ${proof.fault} ${pick}`;
          // Un couvercle ou un aérateur manquant se voit, sans mesure : la preuve est la citation.
          expect({ label, topic: isRight(state, topic) }).toEqual({ label, topic: false });
          expect({ label, others: TOPICS.filter((t) => t !== topic && !isRight(state, t)) }).toEqual({ label, others: [] });
          expect(topicsOf(right)).toContain(topic);
        }
      }
    }
  });

  it('une préférence de la source n’est jamais une erreur', () => {
    const weak = /\b(prefers?|preferred|appreciates?|ideal(ly)?|enjoys?|likes?|perhaps|good starting|provide branches)\b/i;
    const strong = /\b(must|should|need(s|ed)?|never|not|require[sd]?|minimum|at least|essential|avoid|kill|death|die|recommend(ed|s)?)\b/i;
    for (const [id, entries] of Object.entries(planned.species)) {
      for (const entry of entries as { fault: string; quote?: string }[]) {
        if (entry.quote && weak.test(entry.quote)) expect({ id, fault: entry.fault, quote: entry.quote, firm: strong.test(entry.quote) }).toMatchObject({ firm: true });
      }
    }
    for (const [id, entries] of Object.entries(GAME_ADVICE)) {
      const faults = GAME_PROOFS[id].map((proof) => FAULT_TOPIC[proof.fault]);
      for (const entry of entries ?? []) expect({ id, text: entry.text, both: faults.includes(entry.topic) && !['company', 'shelter'].includes(entry.topic) }).toMatchObject({ both: false });
    }
  });

  it('un relevé fautif sort de toutes les plages écrites dans les citations, et le bon relevé y entre', () => {
    const quotesOf = (value: unknown): string[] =>
      Array.isArray(value) ? value.flatMap(quotesOf) : value && typeof value === 'object' ? Object.entries(value).flatMap(([key, v]) => (key === 'quote' ? [String(v)] : quotesOf(v))) : [];
    const range = (text: string, unit: string) => [...text.matchAll(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*(?:°C|°|%)?\\s*(?:[–-]|to|and)\\s*(\\d+(?:[.,]\\d+)?)\\s*${unit}`, 'g'))].map((m) => [m[1], m[2]].map((n) => Number(n.replace(',', '.'))));
    let compared = 0;
    for (const entry of sources.species) {
      const text = quotesOf([entry.air, entry.water]).join(' ¶ ');
      const celsius = range(text, '°?\\s*C\\b');
      const humid = range(text, '(?:%|percent)');
      const acid = [...text.matchAll(/pH[^\d¶]{0,20}(\d+(?:\.\d+)?)\s*(?:[–-]|to|and)\s*(\d+(?:\.\d+)?)/g)].map((m) => [Number(m[1]), Number(m[2])]);
      const within = (value: number, ranges: number[][]) => ranges.some(([min, max]) => value >= min && value <= max);
      const right = rightState(entry.id, 0);
      const check = (value: number | null, ranges: number[][], expected: boolean, label: string) => {
        if (value === null || !ranges.length) return;
        compared += 1;
        expect({ id: entry.id, label, value, within: within(value, ranges) }).toEqual({ id: entry.id, label, value, within: expected });
      };
      check(right.waterTemp, celsius, true, 'eau');
      if (entry.id !== 'treefrog') check(right.air, celsius, true, 'air');
      check(right.ph, acid, true, 'pH');
      if (!RIGHT_CHOICES[entry.id]?.unjudged?.includes('humidity')) check(right.humidity, humid, true, 'humidité');
      if (!RIGHT_CHOICES[entry.id]?.contested?.includes('heat')) check(right.basking, [...celsius, [entry.air?.baskingMin ?? 0, entry.air?.baskingMax ?? 99]], true, 'point chaud');
      check(right.cool, [...celsius, [entry.air?.coolMin ?? 0, entry.air?.coolMax ?? 99]], true, 'côté frais');
      for (const proof of GAME_PROOFS[entry.id]) {
        for (const pick of [0, 0.5, 0.99]) {
          const state = withFault(right, proof, pick);
          if (proof.fault === 'water_cold' || proof.fault === 'water_hot') check(state.waterTemp, celsius, false, proof.fault);
          if (proof.fault === 'air_low' || proof.fault === 'air_high') check(state.air, celsius, false, proof.fault);
          if (proof.fault === 'heat_high') check(state.basking, celsius, false, proof.fault);
          if (proof.fault === 'ph_low') check(state.ph, acid, false, proof.fault);
          if (proof.fault === 'humidity_low' || proof.fault === 'humidity_high') check(state.humidity, humid, false, proof.fault);
        }
      }
    }
    expect(compared).toBeGreaterThan(100);
  });

  it('les sols proposés comme erreur sont déconseillés par la source', () => {
    for (const [id, proofs] of Object.entries(GAME_PROOFS)) {
      for (const type of proofs.flatMap((proof) => proof.types ?? [])) expect(SPECIES.get(id)!.substrate.avoid).toContain(type);
    }
  });

  it('un relevé fautif sort franchement de la plage', () => {
    for (const [id, proofs] of Object.entries(GAME_PROOFS)) {
      const { air, water, minimum } = SPECIES.get(id)!;
      for (const proof of proofs) {
        const s = withFault(rightState(id, 0), proof, 0);
        if (proof.fault === 'heat_low') expect(air!.baskingMin! - s.basking!).toBeGreaterThanOrEqual(4);
        if (proof.fault === 'heat_high') expect(s.basking! - air!.baskingMax!).toBeGreaterThanOrEqual(4);
        if (proof.fault === 'cool_high') expect(s.cool! - air!.coolMax!).toBeGreaterThanOrEqual(4);
        if (proof.fault === 'water_cold') expect(water!.tempMin! - s.waterTemp!).toBeGreaterThanOrEqual(4);
        if (proof.fault === 'water_hot') expect(s.waterTemp! - water!.tempMax!).toBeGreaterThanOrEqual(4);
        if (proof.fault === 'humidity_low') expect(air!.humidityMin! - s.humidity!).toBeGreaterThanOrEqual(15);
        if (proof.fault === 'humidity_high') expect(s.humidity! - air!.humidityMax!).toBeGreaterThanOrEqual(15);
        if (proof.fault === 'ph_low') expect(water!.phMin! - s.ph!).toBeGreaterThanOrEqual(0.8);
        if (proof.fault === 'size_small') {
          const { width, depth, height } = s.dimensions;
          const litres = (width * depth * height) / 1000;
          const short = [[width, minimum!.width], [depth, minimum!.depth], [height, minimum!.height], [litres, minimum!.litres]].some(([value, wanted]) => wanted != null && value! <= wanted * 0.8);
          expect({ id, short }).toEqual({ id, short: true });
        }
      }
    }
  });
});

describe('habitats fabriqués', () => {
  it('l’habitat corrigé est conforme pour chaque espèce et chaque disposition', () => {
    for (const id of GAME_SPECIES_IDS) {
      for (const variant of [0, 1, 2, 3]) {
        const right = rightState(id, variant);
        expect({ id, wrong: TOPICS.filter((topic) => !isRight(right, topic)) }).toEqual({ id, wrong: [] });
      }
    }
  });

  it('une partie n’annonce que de vraies erreurs, et ne tait aucune erreur', () => {
    const played = new Set<string>();
    for (const scope of SCOPES) {
      for (const seed of seeds) {
        const round = buildRound(seed, scope);
        expect(round).toHaveLength(5);
        expect(new Set(round.map((s) => s.speciesId)).size).toBe(5);
        round.forEach((scenario, i) => {
          played.add(scenario.speciesId);
          const topics = scenario.faults.map((fault) => fault.topic);
          expect(topics).toHaveLength(LEVELS[i].faults.length);
          expect(TOPICS.filter((topic) => !isRight(scenario.found, topic))).toEqual(topics);
          expect(TOPICS.filter((topic) => !isRight(scenario.right, topic))).toEqual([]);
          // Avec des animaux en trop, ou quand les sources divergent sur la bonne valeur, la ligne n'est pas donnée pour correcte.
          const doubtful = [...(RIGHT_CHOICES[scenario.speciesId]?.contested ?? []), ...(scenario.faults.some((fault) => fault.code === 'company_many') ? ['size' as const] : [])];
          expect(doubtful.filter((topic) => scenario.rows.includes(topic) && !topics.includes(topic))).toEqual([]);
          // Toujours une réponse possible, et toujours autre chose que des erreurs dans la liste.
          expect(scenario.rows).toEqual(expect.arrayContaining(topics));
          expect(scenario.rows.length).toBeGreaterThanOrEqual(topics.length);
          expect(judge(scenario, topics)).toEqual({ found: topics, missed: [], wrong: [] });
        });
      }
    }
    expect(played.size).toBe(27);
  });

  it('la même graine donne la même partie ; une autre graine en donne une autre', () => {
    expect(buildRound('a', 'all')).toEqual(buildRound('a', 'all'));
    expect(buildRound('a', 'all')).not.toEqual(buildRound('b', 'all'));
  });

  it('respecte le milieu choisi', () => {
    const wet = new Set(['freshwater', 'marine', 'paludarium']);
    for (const seed of seeds.slice(0, 10)) {
      expect(buildRound(seed, 'water').every((s) => wet.has(SPECIES.get(s.speciesId)!.layout))).toBe(true);
      expect(buildRound(seed, 'land').some((s) => wet.has(SPECIES.get(s.speciesId)!.layout))).toBe(false);
    }
  });

  it('annonce le nombre d’erreurs au début, de une à quatre erreurs', () => {
    const round = buildRound('a', 'all');
    expect(round.map((s) => s.announced)).toEqual([true, true, true, false, false]);
    expect(round.map((s) => s.faults.length)).toEqual([1, 2, 2, 3, 4]);
  });

  it('l’habitat du jour est commun, change chaque jour et parcourt toutes les espèces', () => {
    const days = Array.from({ length: 120 }, (_, i) => new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10));
    const daily = days.map((day) => dailyScenario(day));
    expect(dailyScenario(days[3])).toEqual(daily[3]);
    daily.forEach((scenario, i) => {
      if (i) expect(scenario.speciesId).not.toBe(daily[i - 1].speciesId);
      expect(TOPICS.filter((topic) => !isRight(scenario.found, topic))).toEqual(scenario.faults.map((fault) => fault.topic));
      expect(scenario.faults.length).toBeGreaterThanOrEqual(2);
      expect(scenario.announced).toBe(true);
    });
    expect(new Set(daily.map((s) => s.speciesId)).size).toBe(27);
    expect(dayOf(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  it('compte à part les erreurs trouvées, manquées et les fausses alertes', () => {
    const scenario = buildScenario('leopard', 'x', LEVELS[3]);
    const [first, ...rest] = scenario.faults.map((fault) => fault.topic);
    const fine = scenario.rows.find((topic) => !scenario.faults.some((fault) => fault.topic === topic))!;
    expect(judge(scenario, [fine, first])).toEqual({ found: [first], missed: rest, wrong: [fine] });
  });
});

describe('difficulté, indices et réparation', () => {
  it('commence par une erreur qui se voit, finit par ce qu’il faut savoir de l’espèce', () => {
    const kinds = seeds.map((seed) => buildRound(seed, 'all').map((s) => s.faults.map((fault) => FAULT_KIND[fault.code])));
    const share = (level: number, kind: string) => kinds.filter((round) => round[level].includes(kind as never)).length / kinds.length;
    for (const scope of SCOPES) for (const seed of seeds) expect(buildRound(seed, scope)[0].faults.map((fault) => FAULT_KIND[fault.code])).toEqual(['seen']);
    expect(share(4, 'known')).toBeGreaterThan(0.9);
  });

  it('varie les sujets d’erreur : aucun ne domine, et peu reviennent dans une même partie', () => {
    const count = new Map<Topic, number>();
    let total = 0;
    let distinct = 0;
    for (const seed of seeds) {
      const topics = buildRound(seed, 'all').flatMap((s) => s.faults.map((fault) => fault.topic));
      topics.forEach((topic) => count.set(topic, (count.get(topic) ?? 0) + 1));
      total += topics.length;
      distinct += new Set(topics).size;
    }
    expect(Math.max(...count.values()) / total).toBeLessThan(0.2);
    expect(distinct / seeds.length).toBeGreaterThan(8);
  });

  it('un indice désigne deux lignes dont une seule ne va pas, jusqu’à épuisement', () => {
    for (const seed of seeds.slice(0, 40)) {
      for (const scenario of buildRound(seed, 'all')) {
        const wrong = scenario.faults.map((fault) => fault.topic);
        const given: Topic[] = [];
        for (let hint = nextHint(scenario, [], given); hint.length; hint = nextHint(scenario, [], given)) {
          expect(hint.filter((topic) => wrong.includes(topic))).toHaveLength(1);
          expect(hint.some((topic) => given.includes(topic))).toBe(false);
          given.push(...hint);
        }
        expect(given).toEqual(expect.arrayContaining(wrong));
      }
    }
  });

  it('la réparation va de l’habitat fautif à l’habitat conforme, une erreur à la fois', () => {
    for (const seed of seeds.slice(0, 40)) {
      for (const scenario of buildRound(seed, 'all')) {
        const topics = scenario.faults.map((fault) => fault.topic);
        expect(repairedState(scenario, 0)).toEqual(scenario.found);
        topics.forEach((_, done) => expect(TOPICS.filter((topic) => !isRight(repairedState(scenario, done), topic))).toEqual(topics.slice(done)));
        expect(repairedState(scenario, topics.length)).toEqual(scenario.right);
      }
    }
  });
});

describe('« Ce qu’il faut »', () => {
  const of = (id: string) => SPECIES.get(id)!;
  it('la taille compte les animaux présents', () => {
    expect(minimumFor(of('goldfish'), 2)).toMatchObject({ litres: 150, forCount: 2 });
    expect(minimumFor(of('treefrog'), 4)).toMatchObject({ width: 60, height: 100, forCount: 4 });
    expect(minimumFor(of('leopard'), 1)).toEqual(of('leopard').minimum);
    for (const id of GAME_SPECIES_IDS) {
      const { company, dimensions } = rightState(id, 0);
      const wanted = minimumFor(of(id), company ?? 1);
      expect({ id, ok: wanted === null || meetsReference(dimensions, wanted) }).toEqual({ id, ok: true });
    }
  });
  it('le sol proposé convient seul, et l’humidité est celle du jour', () => {
    for (const id of GAME_SPECIES_IDS) expect({ id, grounds: wholeGrounds(of(id)).length > 0, dead: wholeGrounds(of(id)).includes('leaf_litter') }).toEqual({ id, grounds: true, dead: false });
    expect(wholeGrounds(of('hamster'))).toEqual(['paper_bedding']);
    expect(humidityRange(of('chameleon'))).toEqual([40, 50]);
    for (const id of GAME_SPECIES_IDS) {
      const [min, max] = humidityRange(of(id));
      const { humidity } = rightState(id, 0);
      expect({ id, ok: humidity === null || inside(humidity, min, max) }).toEqual({ id, ok: true });
    }
  });
});

describe('scène du jeu', () => {
  it('chaque sujet de la liste a un repère dans l’image, et chaque élément touché son sujet', () => {
    for (const seed of seeds.slice(0, 12)) {
      for (const scenario of buildRound(seed, 'all')) {
        const scene = sceneOf(scenario.found);
        const { width, depth, height } = scene.dimensions;
        for (const topic of scenario.rows) {
          const [x, y, z] = anchorOf(scene, topic);
          expect(Math.abs(x)).toBeLessThanOrEqual(width / 200 + 0.01);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(y).toBeLessThanOrEqual(height / 100 + 0.2);
          expect(Math.abs(z)).toBeLessThanOrEqual(depth / 200 + 0.12);
        }
        for (const item of scene.items) {
          const topic = topicOfItem(item, scenario.rows);
          if (topic) expect(scenario.rows).toContain(topic);
        }
      }
    }
  });

  it('ce qui manque n’est plus dessiné, et revient une fois réparé', () => {
    const right = rightState('python', 0);
    const bare = withFault(right, { fault: 'shelter_none', text: '', source: '' });
    expect(sheltersIn(sceneOf(bare))).toEqual([]);
    expect(sheltersIn(sceneOf(right))).toEqual(expect.arrayContaining(['hide_warm', 'hide_cool', 'hide_humid']));
    const small = withFault(rightState('hamster', 0), { fault: 'wheel_small', text: '', source: '' });
    const wheel = (state: HabitatState) => sceneOf(state).items.find((item) => item.kind === 'wheel')!.size[0];
    expect(wheel(small)).toBeCloseTo(0.18);
    expect(wheel(rightState('hamster', 0))).toBeCloseTo(0.31);
  });
});
