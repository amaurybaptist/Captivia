import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PHOTOS } from '@/content/photos';
import type { QuizLocale } from '../../types';
import { loadRiddles } from '../catalog';
import { clueKindsOf, cluesOf, maskLatin } from '../clues';
import { giveUp, resultOf, revealNext, startRound } from '../engine';
import { answerKey, checkAnswer, normalizeAnswer } from '../match';
import { CLUE_KINDS, type Riddle, type WrittenClueKind } from '../types';

/** Longévité retirée : la source de l'énigme et la fiche Captivia se contredisent, on ne tranche pas. */
const NO_LIFESPAN = ['veiled-chameleon', 'neon-tetra'];
const writtenFor = (id: string) => WRITTEN.filter((kind) => kind !== 'lifespan' || !NO_LIFESPAN.includes(id));

const LOCALES: QuizLocale[] = ['fr', 'en', 'de', 'es', 'it', 'pt'];
const WRITTEN = CLUE_KINDS.filter(
  (kind): kind is WrittenClueKind => kind !== 'latin' && kind !== 'photo',
);
const read = (path: string) => JSON.parse(readFileSync(resolve(__dirname, path), 'utf8'));
const sha = (text: string) => createHash('sha256').update(text).digest('hex');

type Source = { url: string; quote: string; converted?: string };
const sources: {
  verified: { date: string; sha256: string };
  riddles: Record<string, Record<WrittenClueKind | 'latin', Source[]>>;
} = read('../../../../../../docs/QUI-SUIS-JE-SOURCES.json');

/** Nombres d'un texte, virgule décimale et espace des milliers compris, écrits à l'anglaise. */
const numbers = (text: string) =>
  (text.replace(/(\d)[\s\u00a0\u202f.,](?=\d{3}\b)/g, '$1').match(/\d+(?:[.,]\d+)?/g) ?? []).map(
    (value) => value.replace(',', '.'),
  );

const byLocale = {} as Record<QuizLocale, Riddle[]>;
beforeAll(async () => {
  for (const locale of LOCALES) byLocale[locale] = await loadRiddles(locale);
});

describe('Qui suis-je ? : espèces', () => {
  it('propose au moins 100 espèces distinctes, reliées à une fiche et à une photo de l’app', () => {
    const riddles = byLocale.fr;
    expect(riddles.length).toBeGreaterThanOrEqual(100);
    for (const key of ['id', 'scientificName', 'speciesId', 'photo'] as const)
      expect(new Set(riddles.map((riddle) => riddle[key])).size).toBe(riddles.length);
    for (const { photo } of riddles) {
      const { base, widths } = PHOTOS[photo];
      expect(existsSync(resolve(__dirname, `../../../../../public${base}-${widths[0]}.webp`))).toBe(
        true,
      );
    }
  });

  it('ne laisse jamais deux animaux du même groupe à égalité une fois tous les indices écrits lus', () => {
    // Seuls le crapaud (Bufo bufo) et le grand-duc (Bubo bubo) ont le même masque.
    const masks = byLocale.fr.map(
      ({ group, scientificName }) => `${group} ${maskLatin(scientificName)}`,
    );
    expect(masks.filter((mask, index) => masks.indexOf(mask) !== index)).toEqual([]);
  });

  it('ne contredit pas les tailles et longévités de l’atelier d’habitat', () => {
    const { adultSizes } = read('../../../../../../docs/HABITAT-SOURCES.json') as {
      adultSizes: {
        scientificName: string;
        adultLengthCm: { min: number; max: number } | null;
        lifespanYears: { min: number; max: number } | null;
      }[];
    };
    let compared = 0;
    for (const { scientificName, facts } of byLocale.fr) {
      const known = adultSizes.find((entry) => entry.scientificName === scientificName);
      const overlaps = (
        range: [number, number] | null,
        reference: { min: number; max: number } | null,
      ) => !range || !reference || (range[0] <= reference.max && range[1] >= reference.min);
      if (!known) continue;
      compared++;
      expect({ scientificName, size: overlaps(facts.lengthCm, known.adultLengthCm) }).toEqual({
        scientificName,
        size: true,
      });
      expect({ scientificName, age: overlaps(facts.lifespanYears, known.lifespanYears) }).toEqual({
        scientificName,
        age: true,
      });
    }
    expect(compared).toBeGreaterThan(15);
  });
});

describe('Qui suis-je ? : sources', () => {
  it('donne une citation à chaque indice, et tous les nombres des tailles et longévités en viennent', () => {
    expect(Object.keys(sources.riddles)).toEqual(byLocale.fr.map(({ id }) => id));
    for (const { id, clues } of byLocale.fr) {
      for (const kind of [...WRITTEN, 'latin'] as const) {
        expect({ id, kind, count: sources.riddles[id][kind].length > 0 }).toEqual({
          id,
          kind,
          count: true,
        });
        for (const { url, quote } of sources.riddles[id][kind]) {
          expect(url).toMatch(/^https:\/\//);
          expect(quote.trim().split(/\s+/).length).toBeGreaterThanOrEqual(kind === 'latin' ? 2 : 3);
        }
      }
      for (const kind of ['size', 'lifespan'] as const) {
        const proven = sources.riddles[id][kind].flatMap(({ quote, converted }) =>
          numbers(`${quote} ${converted ?? ''}`),
        );
        expect({
          id,
          kind,
          unproven: numbers(clues[kind] ?? '').filter((value) => !proven.includes(value)),
        }).toEqual({ id, kind, unproven: [] });
      }
    }
  });

  it('ne contient aucune citation modifiée depuis le dernier contrôle en ligne', () => {
    // En cas d'échec : python3 scripts/check-companions.py --online
    const lines = Object.values(sources.riddles).flatMap((entry) =>
      Object.values(entry)
        .flat()
        .map(({ url, quote }) => `${url}\t${quote}`),
    );
    expect(sources.verified.sha256).toBe(sha(lines.join('\n')));
  });
});

describe.each(LOCALES)('Qui suis-je ? en %s', (locale) => {
  it('écrit cinq indices par espèce sans jamais livrer un de ses noms', () => {
    for (const riddle of byLocale[locale]) {
      const { id, name, aliases, clues, scientificName } = riddle;
      expect(Object.keys(clues)).toEqual(writtenFor(id));
      const words = (text: string) => ` ${normalizeAnswer(text)} `;
      const secrets = [name, ...aliases, ...scientificName.split(' ')].filter(
        (secret) => normalizeAnswer(secret).length > 2,
      );
      for (const kind of writtenFor(id)) {
        const text = clues[kind]!;
        expect({
          id,
          kind,
          told: secrets.filter((secret) => words(text).includes(words(secret))),
        }).toEqual({ id, kind, told: [] });
        expect({ id, kind, length: text.length > 20 && text.length < 230 }).toEqual({
          id,
          kind,
          length: true,
        });
        expect({ id, bad: /[!¡—]|\p{Extended_Pictographic}/u.test(text) }).toEqual({
          id,
          bad: false,
        });
        if (locale !== 'fr')
          expect(text).not.toBe(byLocale.fr.find((entry) => entry.id === id)!.clues[kind]);
      }
    }
  });

  it('garde les mêmes nombres que le français dans les tailles et les longévités', () => {
    byLocale[locale].forEach(({ id, clues }, index) => {
      for (const kind of ['size', 'lifespan'] as const)
        expect({ id, kind, numbers: numbers(clues[kind] ?? '').sort() }).toEqual({
          id,
          kind,
          numbers: numbers(byLocale.fr[index].clues[kind] ?? '').sort(),
        });
    });
  });

  it('accepte chaque nom pour son espèce et pour aucune autre', () => {
    const riddles = byLocale[locale];
    const problems: string[] = [];
    for (const riddle of riddles) {
      for (const answer of [
        riddle.name,
        ...riddle.aliases,
        riddle.scientificName,
        ...riddle.synonyms,
      ])
        for (const other of riddles) {
          const verdict = checkAnswer(answer, other, riddles, locale);
          if ((other.id === riddle.id) !== (verdict === 'correct'))
            problems.push(`${answer} → ${other.id} : ${verdict}`);
        }
      for (const broad of riddle.broad)
        if (checkAnswer(broad, riddle, riddles, locale) !== 'close')
          problems.push(`${broad} (large) → ${riddle.id}`);
    }
    expect(problems).toEqual([]);
  });

  it('pardonne une lettre oubliée dans un nom assez long, sans désigner un autre animal', () => {
    const riddles = byLocale[locale];
    const problems: string[] = [];
    for (const riddle of riddles) {
      if (answerKey(riddle.name, locale).length < 8) continue;
      const typo = riddle.name.slice(0, 3) + riddle.name.slice(4);
      for (const other of riddles) {
        const verdict = checkAnswer(typo, other, riddles, locale);
        if (other.id !== riddle.id && verdict === 'correct') problems.push(`${typo} → ${other.id}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('suit le texte français', () => {
    const python = (value: unknown): string =>
      value && typeof value === 'object'
        ? `{${Object.entries(value)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([key, item]) => `"${key}": ${python(item)}`)
            .join(', ')}}`
        : JSON.stringify(value);
    if (locale === 'fr') return;
    const digest = sha(
      python(Object.fromEntries(byLocale.fr.map(({ id, name, clues }) => [id, { name, clues }]))),
    );
    expect(read(`../texts/${locale}.json`).sourceSha256).toBe(digest);
  });
});

it('révèle les indices dans l’ordre, la photo en dernier', () => {
  const [riddle] = byLocale.fr;
  expect(cluesOf(riddle, 1).map(({ kind }) => kind)).toEqual(['habitat']);
  expect(cluesOf(riddle).map(({ kind }) => kind)).toEqual([...CLUE_KINDS]);
  expect(cluesOf(riddle).at(-1)).toEqual({ kind: 'photo', photo: riddle.photo });
  expect(maskLatin('Cavia porcellus')).toBe('Ca••• p••••••••');
  expect(maskLatin('Mustela putorius furo')).toBe('Mu••••• p•••••••');
});

it('retire la longévité des énigmes que la fiche contredit, sans indice vide', () => {
  for (const id of NO_LIFESPAN) {
    const riddle = byLocale.fr.find((entry) => entry.id === id)!;
    expect(clueKindsOf(riddle)).toEqual(CLUE_KINDS.filter((kind) => kind !== 'lifespan'));
    let round = startRound(riddle);
    for (let i = 0; i < 10; i++) round = revealNext(round);
    expect(cluesOf(riddle, round.revealed).at(-1)?.kind).toBe('photo');
    expect(resultOf(giveUp(round))).toMatchObject({ clues: 6, total: 6 });
  }
});
