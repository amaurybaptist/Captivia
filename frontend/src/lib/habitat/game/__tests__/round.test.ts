import { drawFreeRound, indexOf, newRound, parseRound, reduceRound, scenariosOf, tallyOf, type GameRound } from '../round';
import { readRound, saveRound } from '../storage';
import type { Topic } from '../types';

const play = (round: GameRound, topics: Topic[]) => reduceRound(topics.reduce((r, topic) => reduceRound(r, { type: 'toggle', topic }), round), { type: 'check' });

describe('déroulé d’une partie', () => {
  it('on coche, on décoche, puis la réponse validée ne change plus', () => {
    let round = newRound('free', 'abc');
    expect(reduceRound(round, { type: 'check' })).toBe(round);
    round = reduceRound(round, { type: 'toggle', topic: 'size' });
    round = reduceRound(round, { type: 'toggle', topic: 'ground' });
    round = reduceRound(round, { type: 'toggle', topic: 'size' });
    expect(round.picks).toEqual(['ground']);
    round = reduceRound(round, { type: 'check' });
    expect(round).toMatchObject({ phase: 'answer', answers: [['ground']], picks: [] });
    expect(reduceRound(round, { type: 'toggle', topic: 'size' })).toBe(round);
  });

  it('réparer, revoir l’état de départ, puis passer au suivant jusqu’au bilan', () => {
    let round = newRound('free', 'abc');
    const scenarios = scenariosOf(round);
    scenarios.forEach((scenario, i) => {
      expect(indexOf(round)).toBe(i);
      round = play(round, scenario.faults.map((fault) => fault.topic));
      expect(indexOf(round)).toBe(i);
      round = reduceRound(round, { type: 'repair' });
      expect(round.phase).toBe('repaired');
      expect(reduceRound(round, { type: 'compare' }).phase).toBe('answer');
      round = reduceRound(round, { type: 'next', total: scenarios.length });
    });
    expect(round.phase).toBe('finished');
    expect(tallyOf(scenarios, round.answers)).toEqual({ found: 12, total: 12, wrong: 0 });
  });

  it('un indice s’ajoute à la recherche, se compte, puis s’efface une fois la réponse validée', () => {
    let round = newRound('free', 'abc');
    const [scenario] = scenariosOf(round);
    round = reduceRound(round, { type: 'hint', scenario });
    expect(round.hints).toHaveLength(2);
    expect(round.hinted).toBe(1);
    // Une seule erreur dans cet habitat : rien de plus à désigner.
    expect(reduceRound(round, { type: 'hint', scenario })).toBe(round);
    round = play(round, [scenario.faults[0].topic]);
    expect(round).toMatchObject({ hints: [], hinted: 1 });
    expect(reduceRound(round, { type: 'hint', scenario })).toBe(round);
  });

  it('l’habitat du jour tient en un seul habitat', () => {
    let round = newRound('daily', '2026-12-22');
    const [scenario] = scenariosOf(round);
    round = play(round, [scenario.faults[0].topic]);
    round = reduceRound(round, { type: 'next', total: 1 });
    expect(round.phase).toBe('finished');
    expect(tallyOf([scenario], round.answers)).toMatchObject({ found: 1, total: scenario.faults.length });
  });
});

describe('partie suivante', () => {
  it('reprend rarement une espèce de la partie qui vient de se jouer', () => {
    const species = (round: GameRound) => scenariosOf(round).map((scenario) => scenario.speciesId);
    // Tirage à graine fixe : le hasard ne décide pas du résultat du test.
    let seed = 1;
    const draw = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (const scope of ['all', 'water', 'land'] as const) {
      let round = drawFreeRound(scope, null, draw);
      let again = 0;
      for (let i = 0; i < 40; i += 1) {
        const next = drawFreeRound(scope, round, draw);
        again += species(next).filter((id) => species(round).includes(id)).length;
        expect(parseRound(next)).toEqual(next);
        round = next;
      }
      expect(again / 40).toBeLessThan(0.5);
    }
  });
});

describe('reprise', () => {
  beforeEach(() => localStorage.clear());

  it('retrouve la partie exacte après un rechargement, à chaque étape', () => {
    let round = newRound('free', 'abc', 'land');
    const [first] = scenariosOf(round);
    for (const step of [{ type: 'hint', scenario: first }, { type: 'toggle', topic: first.rows[0] }, { type: 'check' }, { type: 'repair' }, { type: 'next', total: 5 }] as const) {
      round = reduceRound(round, step);
      saveRound('free', '7', round);
      expect(readRound('free', '7', '2026-12-22')).toEqual(round);
    }
    // Un autre compte sur le même appareil ne la voit pas.
    expect(readRound('free', '8', '2026-12-22')).toBeNull();
  });

  it('les erreurs publiées ont changé depuis : la partie recommence', () => {
    saveRound('free', '7', newRound('free', 'abc'));
    const name = 'captivia:habitat-game:free:v1:7';
    localStorage.setItem(name, JSON.stringify({ ...JSON.parse(localStorage.getItem(name)!), data: 'ancien' }));
    expect(readRound('free', '7', '2026-12-22')).toBeNull();
  });

  it('l’habitat du jour d’hier laisse la place à celui d’aujourd’hui', () => {
    saveRound('daily', '7', newRound('daily', '2026-12-21'));
    expect(readRound('daily', '7', '2026-12-21')).not.toBeNull();
    expect(readRound('daily', '7', '2026-12-22')).toBeNull();
  });

  it('écarte une partie abîmée ou qui ne correspond plus aux données', () => {
    const round = newRound('free', 'abc');
    const [scenario] = scenariosOf(round);
    const absent = (['wheel', 'salinity', 'nest'] as const).find((topic) => !scenario.rows.includes(topic))!;
    for (const bad of [null, 'x', {}, { ...round, seed: '../x' }, { ...round, kind: 'daily' }, { ...round, picks: ['inconnu'] }, { ...round, picks: ['size', 'size'] }, { ...round, picks: [absent] }, { ...round, hints: [absent], hinted: 1 }, { ...round, hints: [scenario.rows[0]] }, { ...round, hinted: -1 }, { ...round, hinted: undefined }, { ...round, phase: 'answer' }, { ...round, phase: 'finished', answers: [[scenario.rows[0]]] }]) {
      expect(parseRound(bad)).toBeNull();
    }
    expect(parseRound(round)).toEqual(round);
  });

  it('continue en mémoire quand le stockage est refusé', () => {
    const refuse = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const round = newRound('free', 'memoire');
    saveRound('free', '9', round);
    refuse.mockRestore();
    expect(readRound('free', '9', '2026-12-22')).toEqual(round);
    saveRound('free', '9', null);
    expect(readRound('free', '9', '2026-12-22')).toBeNull();
  });
});
