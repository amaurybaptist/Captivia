import type { ContentQuestion } from '../content';
import { BONUS_MS, answeredQuestions, drawRound, practiceRound, presentQuestion, reduceRound, scoreOf, startRound, type Round } from '../session';
import { THEMES, type QuizSettings } from '../types';

const settings: QuizSettings = { game: 'questions', theme: 'all', difficulty: 'easy', pace: 'free' };
const animal = { taxon: 'Struthio camelus', name: 'Autruche', sheetId: 1, wikipediaUrl: '', adwUrl: null, image: null };
const bank: ContentQuestion[] = THEMES.flatMap((theme) =>
  Array.from({ length: 6 }, (_, i) => ({
    id: `${theme}-${i}`,
    theme,
    difficulty: i < 4 ? ('easy' as const) : ('hard' as const),
    prompt: `Question ${theme} ${i}`,
    options: ['juste', 'faux A', 'faux B', 'faux C'],
    explanation: 'Parce que.',
    animal,
  })),
);
const content = new Map(bank.map((question) => [question.id, question]));
const good = (round: Round) => round.items[round.answers.length].order.indexOf(0);
const answer = (round: Round, right = true, remainingMs: number | null = null) =>
  reduceRound(round, { type: 'answer', selected: right ? good(round) : (good(round) + 1) % 4, remainingMs });

describe('tirage d’une partie', () => {
  it('prend dix questions du niveau choisi et traverse tous les thèmes', () => {
    const { items } = drawRound(bank, settings, new Set());
    expect(items).toHaveLength(10);
    expect(new Set(items.map(({ id }) => id)).size).toBe(10);
    expect(items.every(({ id }) => content.get(id)?.difficulty === 'easy')).toBe(true);
    expect(new Set(items.map(({ id }) => content.get(id)?.theme)).size).toBe(THEMES.length);
  });

  it('propose d’abord les questions jamais vues', () => {
    const easy = bank.filter(({ difficulty }) => difficulty === 'easy').map(({ id }) => id);
    const unseen = easy.filter((_, i) => i % 2 === 0); // deux par thème : douze
    const seen = new Set(easy.filter((id) => !unseen.includes(id)));
    for (let i = 0; i < 20; i++) expect(drawRound(bank, settings, seen).items.every(({ id }) => unseen.includes(id))).toBe(true);
  });

  it('mélange les réponses : la bonne n’est pas toujours à la même place', () => {
    const places = new Set(Array.from({ length: 80 }, () => startRound(['birds-0'], settings).items[0].order.indexOf(0)));
    expect(places).toEqual(new Set([0, 1, 2, 3]));
  });
});

describe('déroulement', () => {
  it('compte les bonnes réponses et s’arrête après la dernière explication', () => {
    let round = startRound(['birds-0', 'fish-0'], settings);
    round = answer(round);
    expect(round.phase).toBe('feedback');
    expect(answer(round)).toBe(round); // la correction ouverte, une seconde réponse est ignorée
    round = reduceRound(round, { type: 'next' });
    expect(round.phase).toBe('question');
    round = reduceRound(answer(round, false), { type: 'next' });
    expect(round.phase).toBe('finished');
    expect(scoreOf(round)).toBe(1);
    expect(answeredQuestions(round, content).map(({ correct, question }) => [question.id, correct])).toEqual([
      ['birds-0', true],
      ['fish-0', false],
    ]);
  });

  it('au chronomètre : attend le signal, ajoute cinq secondes par bonne réponse, s’arrête à zéro', () => {
    let round = drawRound(bank, { ...settings, pace: 30 }, new Set());
    expect(round).toMatchObject({ phase: 'paused', remainingMs: 30_000 });
    expect(round.items).toHaveLength(24); // toute la réserve du niveau
    round = reduceRound(round, { type: 'resume' });
    round = answer(round, true, 12_000);
    expect(round.remainingMs).toBe(12_000 + BONUS_MS);
    // Le temps ne s'écoule pas pendant la lecture de l'explication.
    expect(reduceRound(round, { type: 'timeout' })).toBe(round);
    round = answer(reduceRound(round, { type: 'next' }), false, 4_000);
    expect(round.remainingMs).toBe(4_000);
    round = reduceRound(reduceRound(round, { type: 'next' }), { type: 'timeout' });
    expect(round).toMatchObject({ phase: 'finished', timedOut: true, remainingMs: 0 });
    expect(round.answers).toHaveLength(2);
  });

  it('se met en pause sans perdre le temps restant', () => {
    const running = reduceRound(startRound(['birds-0'], { ...settings, pace: 60 }), { type: 'resume' });
    const paused = reduceRound(running, { type: 'pause', remainingMs: 41_500 });
    expect(paused).toMatchObject({ phase: 'paused', remainingMs: 41_500 });
    expect(reduceRound(paused, { type: 'resume' })).toMatchObject({ phase: 'question', remainingMs: 41_500 });
  });

  it('reprend les erreurs sans chronomètre ni record', () => {
    expect(practiceRound(['birds-0'], { ...settings, pace: 30 })).toMatchObject({ practice: true, remainingMs: null, phase: 'question' });
  });

  it('présente les réponses dans l’ordre de la partie', () => {
    expect(presentQuestion(bank[0], [2, 0, 3, 1])).toMatchObject({ options: ['faux B', 'juste', 'faux C', 'faux A'], answer: 1 });
  });
});
