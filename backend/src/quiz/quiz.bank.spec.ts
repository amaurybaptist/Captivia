import {
  QUIZ_CATEGORIES,
  QUIZ_DIFFICULTIES,
  QUIZ_LOCALES,
  RANKED_BANK,
} from './quiz.bank';
import { RANKED_ID_PREFIX } from './quiz.constants';
import { QUESTION_COUNT } from './quiz.service';

describe('Banque des parties classées', () => {
  it('garde plusieurs parties sans répétition à chaque niveau, dans chaque thème', () => {
    expect(new Set(RANKED_BANK.map(({ id }) => id)).size).toBe(
      RANKED_BANK.length,
    );
    for (const difficulty of QUIZ_DIFFICULTIES) {
      const level = RANKED_BANK.filter((q) => q.difficulty === difficulty);
      expect(level.length).toBeGreaterThanOrEqual(QUESTION_COUNT * 2);
      for (const category of QUIZ_CATEGORIES)
        expect(
          level.filter((q) => q.category === category).length,
        ).toBeGreaterThanOrEqual(4);
    }
  });

  it('porte le préfixe qui la distingue des anciennes parties', () => {
    expect(
      RANKED_BANK.filter(({ id }) => !id.startsWith(RANKED_ID_PREFIX)),
    ).toEqual([]);
  });

  it.each(QUIZ_LOCALES)(
    'est complète et sans doublon de réponse en %s',
    (locale) => {
      const faulty = RANKED_BANK.filter(({ text }) => {
        const { prompt, options, explanation } = text[locale];
        return (
          ![prompt, explanation, ...options].every((s) =>
            s?.trim(),
          ) ||
          options.length !== 4 ||
          new Set(options.map((o) => o.toLocaleLowerCase(locale))).size !== 4
        );
      }).map(({ id }) => id);
      expect(faulty).toEqual([]);
    },
  );

  it.each(QUIZ_LOCALES)(
    'ne trahit pas la bonne réponse par sa longueur en %s',
    (locale) => {
      const longest = RANKED_BANK.filter(({ text }) => {
        const [good, ...others] = text[locale].options.map((o) => o.length);
        return good > Math.max(...others);
      });
      expect(longest.length / RANKED_BANK.length).toBeLessThanOrEqual(0.35);
    },
  );
});
