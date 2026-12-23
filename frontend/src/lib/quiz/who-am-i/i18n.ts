import type { QuizLocale } from '../types';
import fr from './locales/fr.json';

export type WhoAmICopy = typeof fr;

const loaders: Record<Exclude<QuizLocale, 'fr'>, () => Promise<{ default: WhoAmICopy }>> = {
  en: () => import('./locales/en.json'),
  de: () => import('./locales/de.json'),
  es: () => import('./locales/es.json'),
  it: () => import('./locales/it.json'),
  pt: () => import('./locales/pt.json'),
};

/** Mots du jeu : noms des indices, verdicts, résultats, partage. */
export async function loadWhoAmICopy(locale: QuizLocale): Promise<WhoAmICopy> {
  return locale === 'fr' ? fr : (await loaders[locale]()).default;
}
