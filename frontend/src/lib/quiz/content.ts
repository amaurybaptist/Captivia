/**
 * Contenu du quiz, chargé à la demande : seuls le thème et la langue choisis sont téléchargés.
 * Dans les fichiers, la bonne réponse est toujours la première ; l'ordre affiché est tiré à chaque partie.
 */
import { THEMES, type Difficulty, type QuizAnimal, type QuizImage, type QuizLocale, type QuizQuestion, type Theme, type ThemeChoice } from './types';
import sources from './data/sources.json';

export interface QuestionText {
  prompt: string;
  options: string[];
  explanation: string;
}

export interface QuestionMeta {
  id: string;
  difficulty: Difficulty;
  taxon: string;
}
export interface PhotoMeta extends QuestionMeta {
  theme: Theme;
  /** Trois autres animaux du jeu photo, proposés comme réponses. */
  distractors: string[];
}

/** Question du contenu, réponses dans l'ordre du fichier (la première est la bonne). */
export interface ContentQuestion extends Omit<QuizQuestion, 'answer'> {
  difficulty: Difficulty;
}

export const QUIZ_LOCALES: readonly QuizLocale[] = ['fr', 'en', 'es', 'de', 'it', 'pt'];
export const quizLocale = (value: string): QuizLocale => (QUIZ_LOCALES.includes(value as QuizLocale) ? (value as QuizLocale) : 'fr');

/** Fiche Captivia et compte rendu Animal Diversity Web de chaque animal, quand ils existent (contrôlés au moment de la rédaction). */
const SOURCES: Record<string, { sheet?: number; adw?: true }> = sources as Record<string, { sheet?: number; adw?: true }>;
const read = async <T>(file: Promise<{ default: unknown }>) => (await file).default as T;

type Names = Record<string, string>;
type Images = Record<string, QuizImage>;

/** « Aller » de la recherche Wikipédia : ouvre l'article du nom scientifique, ou les résultats s'il n'existe pas dans cette langue. */
const wikipediaUrl = (taxon: string, locale: QuizLocale) =>
  `https://${locale}.wikipedia.org/w/index.php?title=Special:Search&go=Go&search=${encodeURIComponent(taxon)}`;

const animal = (taxon: string, locale: QuizLocale, names: Names, images: Images): QuizAnimal => {
  const { sheet, adw } = SOURCES[taxon] ?? {};
  return {
    taxon,
    name: names[taxon] ?? taxon,
    sheetId: sheet ?? null,
    wikipediaUrl: wikipediaUrl(taxon, locale),
    adwUrl: adw ? `https://animaldiversity.org/accounts/${taxon.split(' ').slice(0, 2).join('_')}/` : null,
    image: images[taxon] ?? null,
  };
};

const taxonNames = (locale: QuizLocale) => read<Names>(import(`./data/${locale}/taxa.json`));
const imagesOf = (group: Theme | 'photo') => read<Images>(import(`./images/${group}.json`));

export async function loadQuestions(choice: ThemeChoice, locale: QuizLocale): Promise<ContentQuestion[]> {
  if (choice === 'companions') return (await import('./companions/round')).companionContent(locale);
  const themes = choice === 'all' ? THEMES : [choice];
  const names = await taxonNames(locale);
  const banks = await Promise.all(
    themes.map(async (theme) => {
      const [rows, texts, images] = await Promise.all([
        read<QuestionMeta[]>(import(`./data/${theme}.json`)),
        read<Record<string, QuestionText>>(import(`./data/${locale}/${theme}.json`)),
        imagesOf(theme),
      ]);
      return rows.map(({ id, difficulty, taxon }) => ({ id, theme, difficulty, ...texts[id], animal: animal(taxon, locale, names, images) }));
    }),
  );
  return banks.flat();
}

export async function loadPhotoQuestions(locale: QuizLocale, prompt: string): Promise<ContentQuestion[]> {
  const [rows, clues, names, images] = await Promise.all([
    read<PhotoMeta[]>(import('./data/photo.json')),
    read<Record<string, string>>(import(`./data/${locale}/photo.json`)),
    taxonNames(locale),
    imagesOf('photo'),
  ]);
  const taxonOf = new Map(rows.map(({ id, taxon }) => [id, taxon]));
  const nameOf = (id: string) => names[taxonOf.get(id) ?? ''] ?? id;
  return rows.map(({ id, theme, difficulty, taxon, distractors }) => ({
    id,
    theme,
    difficulty,
    prompt,
    options: [id, ...distractors].map(nameOf),
    explanation: clues[id],
    animal: animal(taxon, locale, names, images),
  }));
}

/** Animal d'une question classée : le serveur n'envoie que le nom scientifique et le thème. */
export async function loadAnimal(taxon: string, theme: Theme, locale: QuizLocale): Promise<QuizAnimal> {
  // Hors ligne, la correction reste lisible : sans photo, sous le nom scientifique.
  const [names, images] = await Promise.all([taxonNames(locale).catch(() => ({})), imagesOf(theme).catch(() => ({}))]);
  return animal(taxon, locale, names, images);
}
