import { drawRound, presentQuestion } from '../../session';
import { readRound, readSettings, saveRound, saveSettings } from '../../storage';
import type { QuizSettings } from '../../types';
import { loadCompanionQuestions } from '../bank';
import { companionContent } from '../round';

const settings: QuizSettings = { game: 'questions', theme: 'companions', difficulty: 'easy', pace: 'free' };

describe('thème « Comprendre son animal » dans le moteur du quiz', () => {
  it('met la bonne réponse en premier, quelle que soit sa place dans la banque', async () => {
    const [bank, content] = await Promise.all([loadCompanionQuestions('de'), companionContent('de')]);
    expect(content).toHaveLength(bank.length);
    expect(bank.some(({ answer }) => answer > 0)).toBe(true);
    for (const [i, question] of content.entries()) {
      expect(question.options[0]).toBe(bank[i].options[bank[i].answer]);
      expect([...question.options].sort()).toEqual([...bank[i].options].sort());
      expect(presentQuestion(question, [3, 2, 1, 0]).answer).toBe(3);
    }
  });

  it('renvoie vers une page de l’app, et ouvre les dangers sur le bon animal', async () => {
    const content = await companionContent('fr');
    expect(content.every(({ companion }) => companion?.href?.startsWith('/'))).toBe(true);
    const dog = content.find(({ companion, animal }) => companion?.href?.startsWith('/dangers') && animal.name === 'Chien');
    expect(dog?.companion?.href).toBe('/dangers?groupe=dog');
    // Une question valable pour tout un groupe ne désigne ni espèce ni nom latin.
    const grouped = content.filter(({ companion }) => companion?.wholeGroup);
    expect(grouped.length).toBeGreaterThan(0);
    expect(grouped.every(({ animal }) => animal.sheetId === null && animal.taxon === animal.name)).toBe(true);
  });

  it('retrouve une partie et ses réglages enregistrés', async () => {
    const round = drawRound(await companionContent('fr'), settings, new Set());
    saveRound('appareil', round);
    saveSettings('appareil', settings);
    expect(readRound('appareil')).toEqual(round);
    expect(readSettings('appareil')).toEqual(settings);
  });
});
