import { PHOTOS, type PhotoKey } from '@/content/photos';
import type { QuizLocale } from '../types';
import type { CompanionImage, CompanionQuestion, CompanionQuestionSource } from './types';

/** Textes traduits d'une question (`data/translations/<langue>/companions.json`). */
export interface TranslatedCompanionQuestion {
  id: string;
  animal: string;
  prompt: string;
  options: string[];
  explanation: string;
  didYouKnow: string;
  imageCaption: string;
}

const translations = {
  en: () => import('../data/translations/en/companions.json'),
  de: () => import('../data/translations/de/companions.json'),
  es: () => import('../data/translations/es/companions.json'),
  it: () => import('../data/translations/it/companions.json'),
  pt: () => import('../data/translations/pt/companions.json'),
};

/** Photo créditée au format des images du quiz. */
export function companionImage(key: PhotoKey, caption: string): CompanionImage {
  const { base, widths, ratio, credit, commonsTitle } = PHOTOS[key];
  const width = widths[Math.min(1, widths.length - 1)];
  return {
    src: `${base}-${width}.webp`,
    title: commonsTitle,
    width,
    height: Math.round(width / ratio),
    creator: credit.author,
    licenseName: credit.license,
    licenseUrl: credit.licenseUrl ?? 'https://commons.wikimedia.org/wiki/Commons:Licensing',
    sourcePage: credit.sourceUrl,
    caption,
  };
}

/** Thème « Comprendre son animal » dans la langue voulue, chargé à la demande. */
export async function loadCompanionQuestions(
  locale: QuizLocale = 'fr',
): Promise<CompanionQuestion[]> {
  const bank = (await import('../data/companions.json')).default as CompanionQuestionSource[];
  const translated: TranslatedCompanionQuestion[] =
    locale === 'fr' ? [] : (await translations[locale]()).default.questions;
  const byId = new Map(translated.map((question) => [question.id, question]));
  return bank.map((question) => {
    const text = byId.get(question.id);
    if (locale !== 'fr' && !text) throw new Error(`Missing ${locale}/${question.id}`);
    const { imageCaption, ...words } = text ?? { imageCaption: question.animal };
    return {
      ...question,
      ...words,
      category: 'companions',
      ...(question.photo ? { image: companionImage(question.photo, imageCaption) } : {}),
    };
  });
}
