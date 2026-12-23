import type { QuizLocale } from '../types';
import type { Riddle, RiddleData, RiddleText } from './types';

const texts = {
  fr: () => import('./texts/fr.json'),
  en: () => import('./texts/en.json'),
  de: () => import('./texts/de.json'),
  es: () => import('./texts/es.json'),
  it: () => import('./texts/it.json'),
  pt: () => import('./texts/pt.json'),
};

/** Énigmes dans la langue voulue, dans l'ordre du fichier commun. */
export async function loadRiddles(locale: QuizLocale = 'fr'): Promise<Riddle[]> {
  const [{ default: data }, { default: file }] = await Promise.all([
    import('./riddles.json'),
    texts[locale](),
  ]);
  const byId = file.riddles as Record<string, RiddleText>;
  return (data as unknown as RiddleData[]).map((riddle) => {
    const text = byId[riddle.id];
    if (!text) throw new Error(`Missing ${locale}/${riddle.id}`);
    return { ...riddle, ...text };
  });
}
