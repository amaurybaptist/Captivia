/** Contrôles du contenu : ils remplacent les anciens scripts Python, et tournent à chaque modification. */
import fs from 'node:fs';
import path from 'node:path';
import { loadPhotoQuestions, loadQuestions, type PhotoMeta, type QuestionMeta, type QuestionText } from '../content';
import { QUIZ_LOCALES } from '../locale';
import { ROUND_LENGTH } from '../session';
import { DIFFICULTIES, THEMES, type QuizImage, type QuizLocale } from '../types';

const root = path.resolve(__dirname, '../../../..');
const json = <T>(file: string): T => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const data = <T>(file: string) => json<T>(`src/lib/quiz/data/${file}.json`);
const manifest = json<Record<string, QuizImage & { bytes: number }>>('src/lib/quiz/image-assets.json');
const banks = Object.fromEntries(THEMES.map((theme) => [theme, data<QuestionMeta[]>(theme)])) as Record<string, QuestionMeta[]>;
const photos = data<PhotoMeta[]>('photo');
const textsOf = (locale: QuizLocale) => THEMES.flatMap((theme) => Object.entries(data<Record<string, QuestionText>>(`${locale}/${theme}`)));

/** Mots et tournures brésiliens, à remplacer par leur équivalent européen (« \b » ignore les accents, d'où les bornes). */
const BRAZILIAN =
  /(?<!\p{L})(?:vocês?|cachorr[oa]s?|xícaras?|(?:oxi|hidro|nitro)gênio|úmid[oa]s?|umidade|gêneros?|fenômenos?|econômic[oa]s?|café da manhã|geladeira|ônibus|bebês?|registros?|trem|equipe|usuári[oa]s?|celular|planejar?|pegar|xampu|contato|banheiro|esportes?|água-viva|águas-vivas|camundongos?|Groenlândia|Vietnã|Quênia|Irã|polonês|(?:está|estão|estava|estavam) \p{L}+ndo)(?!\p{L})/iu;

describe('banque de questions', () => {
  it('permet au moins une partie complète, sans répétition, dans chaque thème et à chaque niveau', () => {
    for (const theme of THEMES)
      for (const difficulty of DIFFICULTIES) expect(banks[theme].filter((row) => row.difficulty === difficulty).length).toBeGreaterThanOrEqual(ROUND_LENGTH);
    const ids = Object.values(banks).flat().map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(QUIZ_LOCALES)('est complète en %s : mêmes questions, quatre réponses distinctes', (locale) => {
    for (const theme of THEMES) expect(Object.keys(data<object>(`${locale}/${theme}`)).sort()).toEqual(banks[theme].map(({ id }) => id).sort());
    const faulty = textsOf(locale).filter(
      ([, { prompt, options, explanation }]) =>
        ![prompt, explanation, ...options].every((text) => text?.trim()) || new Set(options.map((option) => option.toLocaleLowerCase(locale))).size !== 4,
    );
    expect(faulty.map(([id]) => id)).toEqual([]);
  });

  it.each(QUIZ_LOCALES)('ne trahit pas la bonne réponse par sa longueur en %s', (locale) => {
    const texts = textsOf(locale);
    const longest = texts.filter(([, { options }]) => options[0].length > Math.max(...options.slice(1).map(({ length }) => length)));
    // Au hasard, la bonne réponse serait la plus longue une fois sur quatre.
    expect(longest.length / texts.length).toBeLessThanOrEqual(0.35);
  });

  it('ne reprend pas une question réservée aux parties classées', () => {
    const ranked = json<{ text: Record<QuizLocale, QuestionText> }[]>('../backend/src/quiz/data/ranked.json');
    const reserved = new Set(ranked.map(({ text }) => text.fr.prompt));
    expect(textsOf('fr').filter(([, { prompt }]) => reserved.has(prompt))).toEqual([]);
  });

  it.each(QUIZ_LOCALES)('garde le ton de Captivia en %s', (locale) => {
    const all = [...textsOf(locale).flatMap(([, { prompt, options, explanation }]) => [prompt, explanation, ...options]), ...Object.values(data<Record<string, string>>(`${locale}/photo`))];
    expect(all.filter((text) => /[!\p{Extended_Pictographic}]|\?\?|\bTODO\b/u.test(text))).toEqual([]);
  });

  it('est en portugais européen', () => {
    const all = [...textsOf('pt').flatMap(([, { prompt, options, explanation }]) => [prompt, explanation, ...options]), ...Object.values(data<Record<string, string>>('pt/photo')), ...Object.values(data<Record<string, string>>('pt/taxa'))];
    expect(all.filter((text) => BRAZILIAN.test(text))).toEqual([]);
  });
});

describe('jeu photo', () => {
  it('propose quatre animaux différents, du même groupe quand la question est difficile', async () => {
    const theme = new Map(photos.map((row) => [row.id, row.theme]));
    for (const { id, distractors, difficulty } of photos) {
      expect(new Set([id, ...distractors]).size).toBe(4);
      expect(distractors.every((other) => theme.has(other))).toBe(true);
      if (difficulty === 'hard') expect(distractors.filter((other) => theme.get(other) === theme.get(id)).length).toBeGreaterThanOrEqual(1);
    }
    for (const difficulty of DIFFICULTIES) expect(photos.filter((row) => row.difficulty === difficulty).length).toBeGreaterThanOrEqual(ROUND_LENGTH);
  });

  it.each(QUIZ_LOCALES)('a un nom et des indices pour chaque animal en %s', async (locale) => {
    const questions = await loadPhotoQuestions(locale, '?');
    expect(questions.filter(({ options, explanation }) => new Set(options).size !== 4 || !explanation?.trim()).map(({ id }) => id)).toEqual([]);
  });
});

describe('animaux et photos', () => {
  it('une question classée reste corrigée quand les noms et les photos ne se chargent pas', async () => {
    const offline = () => {
      throw new Error('réseau');
    };
    jest.resetModules();
    jest.doMock('../data/fr/taxa.json', offline);
    jest.doMock('../images/birds.json', offline);
    const { loadAnimal } = await import('../content');
    await expect(loadAnimal('Struthio camelus', 'birds', 'fr')).resolves.toMatchObject({ name: 'Struthio camelus', image: null });
    jest.dontMock('../data/fr/taxa.json');
    jest.dontMock('../images/birds.json');
    jest.resetModules();
  });

  const taxa = new Set([...Object.values(banks).flat(), ...photos].map(({ taxon }) => taxon));

  it.each(QUIZ_LOCALES)('chaque animal a un nom courant en %s', (locale) => {
    const names = data<Record<string, string>>(`${locale}/taxa`);
    expect([...taxa].filter((taxon) => !names[taxon]?.trim())).toEqual([]);
  });

  it('chaque question chargée a sa photo créditée', async () => {
    const questions = [...(await loadQuestions('all', 'fr')), ...(await loadPhotoQuestions('fr', '?'))];
    const uncredited = questions.filter(({ animal: { image } }) => !image?.creator || !image.licenseName || !image.licenseUrl.startsWith('https://') || !/^https:\/\/(?:commons\.wikimedia|www\.inaturalist)\.org\//.test(image.sourcePage));
    expect(uncredited.map(({ id }) => id)).toEqual([]);
  });

  it('les photos restent légères, et aucune ne traîne sans emploi', () => {
    const files = fs.readdirSync(path.join(root, 'public/quiz/images'));
    expect(files.sort()).toEqual(Object.values(manifest).map(({ src }) => path.basename(src)).sort());
    const sizes = files.map((file) => fs.statSync(path.join(root, 'public/quiz/images', file)).size);
    expect(Math.max(...sizes)).toBeLessThan(150 * 1024);
    expect(sizes.reduce((sum, size) => sum + size, 0) / sizes.length).toBeLessThan(70 * 1024);
  });

  it('les fiches Captivia liées sont celles du bon animal', () => {
    const folder = path.join(root, '../backend/prisma');
    const catalog = new Set<string>();
    for (const file of fs.readdirSync(folder).filter((name) => /\.ts$|^breeds-data\.json$/.test(name)))
      for (const [, id, taxon] of fs.readFileSync(path.join(folder, file), 'utf8').matchAll(/speciesId"?:\s*(\d+)[^]{0,200}?scientificName"?:\s*["'`]([^"'`]+)/g)) catalog.add(`${id} ${taxon}`);
    const wrong = Object.entries(data<Record<string, { sheet?: number }>>('sources')).filter(([taxon, { sheet }]) => sheet && !catalog.has(`${sheet} ${taxon}`));
    expect(wrong).toEqual([]);
  });
});
