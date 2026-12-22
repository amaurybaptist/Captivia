import type { QuizLocale } from '../../types';
import { loadRiddles } from '../catalog';
import { DAILY_EDITIONS, dailyRiddle, freeRiddles } from '../daily';
import {
  giveUp,
  guess,
  resultOf,
  revealNext,
  startRound,
  TOTAL_CLUES,
  type Round,
} from '../engine';
import { loadWhoAmICopy } from '../i18n';
import { checkAnswer, type Verdict } from '../match';
import { shareText } from '../share';
import type { Riddle } from '../types';

const LOCALES: QuizLocale[] = ['fr', 'en', 'de', 'es', 'it', 'pt'];
let riddles: Riddle[];
let byId: Record<string, Riddle>;
beforeAll(async () => {
  riddles = await loadRiddles('fr');
  byId = Object.fromEntries(riddles.map((riddle) => [riddle.id, riddle]));
});

const day = (offset: number) => new Date(Date.UTC(2026, 11, 1 + offset)).toISOString().slice(0, 10);

describe('énigme du jour', () => {
  it('est la même pour tout le monde, dans toutes les langues', async () => {
    const english = await loadRiddles('en');
    for (const date of ['2026-12-01', '2027-02-14', '2028-02-29'])
      expect(dailyRiddle(english, date)!.riddle.id).toBe(dailyRiddle(riddles, date)!.riddle.id);
    expect(dailyRiddle(riddles, '2026-12-01')!.number).toBe(1);
    expect(dailyRiddle(riddles, '2026-12-31')!.number).toBe(31);
  });

  it('passe toutes les espèces avant d’en répéter une, sans deux groupes identiques de suite', () => {
    const { count } = DAILY_EDITIONS[0];
    expect(count).toBeLessThanOrEqual(riddles.length);
    for (const start of [0, 37]) {
      const played = Array.from(
        { length: count },
        (_, index) => dailyRiddle(riddles, day(start + index))!.riddle,
      );
      expect(new Set(played.map(({ id }) => id)).size).toBe(count);
      const repeats = played.slice(1).filter(({ group }, index) => group === played[index].group);
      expect(repeats.length).toBeLessThanOrEqual(1);
    }
  });

  it('ne change pas quand de nouvelles espèces attendent la prochaine édition', () => {
    const more = [...riddles, { ...riddles[0], id: 'nouvelle-espece' }];
    for (let offset = 0; offset < 200; offset++)
      expect(dailyRiddle(more, day(offset))!.riddle.id).toBe(
        dailyRiddle(riddles, day(offset))!.riddle.id,
      );
  });

  it('n’existe pas avant le premier jour ni pour une date illisible', () => {
    expect(dailyRiddle(riddles, '2026-11-30')).toBeNull();
    expect(dailyRiddle(riddles, 'hier')).toBeNull();
    expect(dailyRiddle([], '2027-01-01')).toBeNull();
  });
});

describe('partie libre', () => {
  it('tire des espèces différentes et laisse de côté celles déjà vues', () => {
    const exclude = riddles.slice(0, 50).map(({ id }) => id);
    const round = freeRiddles(riddles, 10, { exclude });
    expect(new Set(round.map(({ id }) => id)).size).toBe(10);
    expect(round.some(({ id }) => exclude.includes(id))).toBe(false);
    // Tout a été vu : on recommence plutôt que de ne rien proposer.
    expect(freeRiddles(riddles, 3, { exclude: riddles.map(({ id }) => id) })).toHaveLength(3);
  });
});

describe('comparaison des réponses', () => {
  const cases: [QuizLocale, string, string, Verdict][] = [
    // Accents, casse, ponctuation, articles et phrases.
    ['fr', 'Hérisson pygmée africain', 'african-pygmy-hedgehog', 'correct'],
    ['fr', 'LAPIN', 'rabbit', 'correct'],
    ['fr', 'c’est un furet !', 'ferret', 'correct'],
    ['fr', 'l’axolotl', 'axolotl', 'correct'],
    ['fr', 'cochon dinde', 'guinea-pig', 'correct'],
    // Pluriels, synonymes, nom scientifique.
    ['fr', 'chevaux', 'horse', 'correct'],
    ['fr', 'les perruches ondulées', 'budgerigar', 'correct'],
    ['fr', 'pogona', 'bearded-dragon', 'correct'],
    ['fr', 'cobaye', 'guinea-pig', 'correct'],
    ['fr', 'Python regius', 'ball-python', 'correct'],
    ['fr', 'mustela putorius', 'ferret', 'correct'],
    ['fr', 'Elaphe guttata', 'corn-snake', 'correct'],
    // Fautes de frappe.
    ['fr', 'calopsite', 'cockatiel', 'correct'],
    ['fr', 'axolot', 'axolotl', 'correct'],
    ['fr', 'chinchila', 'chinchilla', 'correct'],
    ['fr', 'gupy', 'guppy', 'correct'],
    ['fr', 'corydoras cuivre', 'bronze-corydoras', 'correct'],
    ['fr', 'poisson néon', 'neon-tetra', 'correct'],
    ['fr', 'poisson-chat', 'cat', 'wrong'],
    // Nom trop large : bonne piste, sans pénalité.
    ['fr', 'hamster', 'winter-white-hamster', 'close'],
    ['fr', 'un serpent', 'corn-snake', 'close'],
    ['fr', 'ara', 'scarlet-macaw', 'close'],
    ['fr', 'poisson', 'guppy', 'close'],
    ['fr', 'cygne blanc', 'mute-swan', 'close'],
    ['fr', 'conure à queue rouge', 'green-cheeked-conure', 'close'],
    ['fr', 'corydoras poivré', 'bronze-corydoras', 'close'],
    ['fr', 'pithon', 'ball-python', 'close'],
    ['fr', 'araignée', 'scarlet-macaw', 'wrong'],
    ['fr', 'poisson tigre', 'oscar', 'wrong'],
    // Voisins : une autre espèce du jeu n’est jamais acceptée.
    ['fr', 'rat', 'cat', 'wrong'],
    ['fr', 'chat', 'rat', 'wrong'],
    ['fr', 'ara bleu', 'scarlet-macaw', 'wrong'],
    ['fr', 'néon bleu', 'cardinal-tetra', 'wrong'],
    ['fr', 'caméléon casqué', 'panther-chameleon', 'wrong'],
    ['fr', 'lama', 'alpaca', 'wrong'],
    ['fr', 'dinosaure', 'emu', 'wrong'],
    ['fr', '…', 'emu', 'empty'],
    // Les autres langues : articles, pluriels, mots composés, fautes.
    ['en', 'a budgie', 'budgerigar', 'correct'],
    ['en', 'Mice', 'mouse', 'correct'],
    ['en', 'the ball python', 'ball-python', 'correct'],
    ['en', 'chincilla', 'chinchilla', 'correct'],
    ['en', 'a hamster', 'syrian-hamster', 'close'],
    ['en', 'green python', 'ball-python', 'close'],
    ['en', 'dog', 'cat', 'wrong'],
    ['de', 'das Meerschweinchen', 'guinea-pig', 'correct'],
    ['de', 'Meerschweine', 'guinea-pig', 'correct'],
    ['de', 'Koenigspython', 'ball-python', 'correct'],
    ['de', 'Zwerghamster', 'roborovski-hamster', 'close'],
    ['de', 'die Katze', 'dog', 'wrong'],
    ['es', 'los conejos', 'rabbit', 'correct'],
    ['es', 'huron', 'ferret', 'correct'],
    ['es', 'un loro', 'african-grey', 'close'],
    ['es', 'perro', 'cat', 'wrong'],
    ['it', 'il porcellino d’India', 'guinea-pig', 'correct'],
    ['it', 'furetti', 'ferret', 'correct'],
    ['it', 'un serpente', 'corn-snake', 'close'],
    ['it', 'gatto', 'rat', 'wrong'],
    ['pt', 'os coelhos', 'rabbit', 'correct'],
    ['pt', 'porquinho da India', 'guinea-pig', 'correct'],
    ['pt', 'cão', 'dog', 'correct'],
    ['pt', 'uma cobra', 'corn-snake', 'close'],
    ['pt', 'gato', 'rat', 'wrong'],
  ];
  it.each(cases)('%s : « %s » pour %s → %s', async (locale, input, id, verdict) => {
    const list = await loadRiddles(locale);
    expect(checkAnswer(input, list.find((riddle) => riddle.id === id)!, list, locale)).toBe(
      verdict,
    );
  });
});

describe('déroulé d’une partie', () => {
  const play = (round: Round, answer: string) => guess(round, answer, byId.ferret, riddles, 'fr');

  it('ouvre un indice à chaque erreur et compte les points à l’envers des indices', () => {
    let round = startRound(byId.ferret);
    expect(round.revealed).toBe(1);
    round = play(round, 'chat');
    round = play(round, 'chien');
    expect(round.revealed).toBe(3);
    expect(resultOf(round)).toBeNull();
    round = play(round, 'un furet');
    expect(round.status).toBe('found');
    expect(resultOf(round)).toEqual({ found: true, clues: 3, points: 5, rank: 'sharp' });
    expect(play(round, 'chat')).toBe(round);
    expect(revealNext(round)).toBe(round);
    expect(giveUp(round)).toBe(round);
  });

  it('ne fait rien payer pour une réponse vide, répétée ou trop large', () => {
    const start = startRound(byId.ferret);
    expect(play(start, '  … ')).toBe(start);
    const once = play(start, 'Chat');
    expect(play(once, 'le chat')).toBe(once);
    const dwarf = byId['winter-white-hamster'];
    const near = guess(startRound(dwarf), 'hamster', dwarf, riddles, 'fr');
    expect(near).toMatchObject({ revealed: 1, status: 'playing', guesses: [{ verdict: 'close' }] });
  });

  it('se termine devant la photo : gagné, perdu ou abandonné', () => {
    let round = startRound(byId.ferret);
    for (let i = 0; i < 10; i++) round = revealNext(round);
    expect(round.revealed).toBe(TOTAL_CLUES);
    expect(resultOf(play(round, 'furet'))).toEqual({
      found: true,
      clues: 7,
      points: 1,
      rank: 'photo',
    });
    expect(resultOf(play(round, 'chat'))).toEqual({
      found: false,
      clues: 7,
      points: 0,
      rank: 'missed',
    });
    expect(resultOf(giveUp(startRound(byId.ferret)))).toMatchObject({ found: false, points: 0 });
  });
});

describe('partage', () => {
  it.each(LOCALES)('%s : numéro et score, jamais l’animal ni ses indices', async (locale) => {
    const list = await loadRiddles(locale);
    const copy = await loadWhoAmICopy(locale);
    const { number, riddle } = dailyRiddle(list, '2027-01-10')!;
    let round = revealNext(revealNext(startRound(riddle)));
    round = guess(round, riddle.name, riddle, list, locale);
    const text = shareText(resultOf(round)!, copy, { number, url: 'https://exemple.test/jeu' });
    expect(text).toContain('41');
    expect(text).toContain('●●●○○○○');
    expect(text).toMatch(/https:\/\/exemple\.test\/jeu$/);
    expect(text).not.toMatch(/[{}]|\p{Extended_Pictographic}/u);
    for (const secret of [
      riddle.name,
      ...riddle.aliases,
      ...riddle.scientificName.split(' '),
      ...Object.values(riddle.clues),
    ])
      expect(text.toLowerCase()).not.toContain(secret.toLowerCase());
    const first = shareText({ found: true, clues: 1, points: 7, rank: 'expert' }, copy);
    expect(first.split('\n')).toEqual([copy.share.freeTitle, copy.share.foundOne, '●○○○○○○']);
    expect(shareText({ found: false, clues: 7, points: 0, rank: 'missed' }, copy)).toContain(
      copy.share.missed,
    );
  });

  it('garde les mêmes clés et variables dans les six langues', async () => {
    const shape = (value: unknown, path = ''): string[] =>
      typeof value === 'string'
        ? [`${path}:${(value.match(/\{\w+\}/g) ?? []).sort().join()}`]
        : Object.entries(value as object).flatMap(([key, child]) => shape(child, `${path}.${key}`));
    const reference = shape(await loadWhoAmICopy('fr')).sort();
    for (const locale of LOCALES)
      expect(shape(await loadWhoAmICopy(locale)).sort()).toEqual(reference);
  });
});
