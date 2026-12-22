import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PHOTOS } from '@/content/photos';
import { DISCOVERY_LENGTH, prepareQuestions } from '../../engine';
import type { Difficulty, Question, QuizLocale } from '../../types';
import { loadCompanionQuestions } from '../bank';
import { companionPath, SPECIES_IDS, studioSpeciesId } from '../links';
import { scopesOf } from '../species';
import type { CompanionQuestion } from '../types';

const LOCALES: QuizLocale[] = ['fr', 'en', 'de', 'es', 'it', 'pt'];
const LEVELS: Difficulty[] = ['easy', 'medium', 'hard'];
const read = (path: string) => JSON.parse(readFileSync(resolve(__dirname, path), 'utf8'));
const sha = (text: string) => createHash('sha256').update(text).digest('hex');

type Source = { url: string; quote: string; for: 'answer' | 'explanation' | 'didYouKnow' };
const sources: {
  verified: { date: string; sha256: string };
  questions: Record<string, { sources: Source[]; falseBecause: string }>;
} = read('../../../../../../docs/QUIZ-SOURCES.json');

let bank: CompanionQuestion[];
beforeAll(async () => {
  bank = await loadCompanionQuestions('fr');
});

describe('Comprendre son animal : banque', () => {
  it('compte au moins 150 questions, dont 45 par niveau, toutes distinctes', () => {
    expect(bank.length).toBeGreaterThanOrEqual(150);
    for (const level of LEVELS)
      expect(bank.filter(({ difficulty }) => difficulty === level).length).toBeGreaterThanOrEqual(
        45,
      );
    expect(new Set(bank.map(({ id }) => id)).size).toBe(bank.length);
    expect(new Set(bank.map(({ prompt }) => prompt.toLowerCase())).size).toBe(bank.length);
  });

  it('ne trahit pas la réponse par sa place ni par sa longueur', () => {
    for (const position of [0, 1, 2, 3]) {
      const share = bank.filter(({ answer }) => answer === position).length / bank.length;
      expect(share).toBeGreaterThan(0.2);
      expect(share).toBeLessThan(0.3);
    }
    const longest = bank.filter(({ options, answer }) =>
      options.every((option, index) => index === answer || option.length < options[answer].length),
    );
    expect(longest.length / bank.length).toBeLessThan(0.36);
  });

  it('relie chaque question à une espèce, à son groupe et à une page de l’app', () => {
    for (const question of bank) {
      const [main] = question.species;
      expect({ id: question.id, known: SPECIES_IDS[main] }).toEqual({
        id: question.id,
        known: expect.any(Number),
      });
      expect(companionPath(question)).toMatch(/^\/(species|habitat)/);
      if (question.page === 'habitat') expect(studioSpeciesId(main)).toBeTruthy();
      if (question.scope) {
        const scopes = scopesOf({ scientificName: main, class: GBIF_CLASS[question.group] });
        expect({ id: question.id, scopes }).toEqual({
          id: question.id,
          scopes: expect.arrayContaining([question.scope]),
        });
      }
    }
  });

  it('n’utilise que des photos créditées et présentes dans l’app', () => {
    const shown = bank.filter(({ photo }) => photo);
    expect(shown.length).toBeGreaterThan(bank.length / 2);
    for (const { photo, image } of shown) {
      expect(PHOTOS[photo!]).toBeDefined();
      expect(existsSync(resolve(__dirname, `../../../../../public${image!.src}`))).toBe(true);
      expect(image!.creator).toBeTruthy();
      expect(image!.caption).toBeTruthy();
    }
  });

  it('se joue avec le moteur existant, à chaque niveau', () => {
    for (const difficulty of LEVELS) {
      const round = prepareQuestions(
        bank as unknown as Question[],
        { category: 'companions' as never, mode: 'discovery', duration: 60, difficulty },
        () => 0.37,
      );
      expect(round).toHaveLength(DISCOVERY_LENGTH);
      for (const { id, options, answer } of round) {
        const original = bank.find((question) => question.id === id)!;
        expect(options[answer]).toBe(original.options[original.answer]);
      }
    }
  });
});

const GBIF_CLASS: Record<string, string> = {
  mammal: 'Mammalia',
  bird: 'Aves',
  reptile: 'Reptilia',
  amphibian: 'Amphibia',
  fish: 'Actinopterygii',
};

describe('Comprendre son animal : sources', () => {
  it('appuie chaque question sur une citation qui prouve la réponse et une autre pour l’anecdote', () => {
    expect(Object.keys(sources.questions)).toEqual(bank.map(({ id }) => id));
    for (const [id, entry] of Object.entries(sources.questions)) {
      const uses = entry.sources.map((source) => source.for);
      expect({ id, uses }).toEqual({ id, uses: expect.arrayContaining(['answer', 'didYouKnow']) });
      expect(entry.falseBecause.length).toBeGreaterThan(20);
      for (const { url, quote } of entry.sources) {
        expect(url).toMatch(/^https:\/\//);
        expect(quote.trim().split(/\s+/).length).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it('ne contient aucune citation modifiée depuis le dernier contrôle en ligne', () => {
    // En cas d'échec : python3 scripts/check-companions.py --online
    const lines = Object.values(sources.questions).flatMap((entry) =>
      entry.sources.map(({ url, quote }) => `${url}\t${quote}`),
    );
    expect(sources.verified.sha256).toBe(sha(lines.join('\n')));
  });
});

describe('Comprendre son animal : langues', () => {
  it.each(LOCALES)(
    '%s : textes complets, distincts et conformes au ton de l’app',
    async (locale) => {
      const questions = await loadCompanionQuestions(locale);
      expect(questions.map(({ id, answer }) => [id, answer])).toEqual(
        bank.map(({ id, answer }) => [id, answer]),
      );
      questions.forEach((question, index) => {
        const { id, animal, prompt, options, explanation, didYouKnow } = question;
        const texts = [animal, prompt, explanation, didYouKnow, ...options];
        expect(texts.every((text) => text.trim() === text && text.length > 0)).toBe(true);
        expect({
          id,
          bad: texts.filter((text) => /[!¡]|\p{Extended_Pictographic}|—|\b\d+\s?mg\b/u.test(text)),
        }).toEqual({ id, bad: [] });
        expect(options).toHaveLength(4);
        expect(new Set(options.map((option) => option.toLowerCase())).size).toBe(4);
        expect(prompt.endsWith('?')).toBe(true);
        const lengths = options.map((option) => option.length);
        const [short, long] = [Math.min(...lengths), Math.max(...lengths)];
        expect({ id, gap: long > 2.2 * short && long - short > 20 }).toEqual({ id, gap: false });
        if (locale !== 'fr')
          for (const key of ['prompt', 'explanation', 'didYouKnow'] as const)
            expect(question[key]).not.toBe(bank[index][key]);
      });
    },
  );

  it('signale une traduction plus ancienne que le texte français', () => {
    // Même empreinte que scripts/check-quiz-content.py : JSON à clés triées, séparateurs « , » et « : ».
    const python = (value: unknown): string =>
      Array.isArray(value)
        ? `[${value.map(python).join(', ')}]`
        : value && typeof value === 'object'
          ? `{${Object.entries(value)
              .sort(([a], [b]) => (a < b ? -1 : 1))
              .map(([key, item]) => `"${key}": ${python(item)}`)
              .join(', ')}}`
          : JSON.stringify(value);
    const digest = sha(
      python(
        bank.map(({ animal, prompt, options, explanation, didYouKnow }) => ({
          animal,
          prompt,
          options,
          explanation,
          didYouKnow,
          imageCaption: animal,
        })),
      ),
    );
    for (const locale of LOCALES.slice(1)) {
      const file = read(`../../data/translations/${locale}/companions.json`);
      expect({ locale: file.locale, digest: file.sourceSha256 }).toEqual({ locale, digest });
    }
  });
});
