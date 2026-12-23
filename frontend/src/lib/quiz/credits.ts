/** Crédits des photos du quiz. À n'importer que depuis une page serveur : le manifeste complet pèse plusieurs centaines de Ko. */
import type { QuizImage, QuizLocale } from './types';

export interface PhotoCredit {
  animal: string;
  creator: string;
  licence: string;
  /** Page de la photo d'origine (Wikimedia Commons ou iNaturalist). */
  source: string;
}

export async function quizPhotoCredits(locale: QuizLocale): Promise<{ photos: PhotoCredit[]; licences: { name: string; url: string }[] }> {
  const manifest = (await import('./image-assets.json')).default as unknown as Record<string, QuizImage>;
  const names = (await import(`./data/${locale}/taxa.json`)).default as Record<string, string>;
  const licences = new Map(Object.values(manifest).map(({ licenseName, licenseUrl }) => [licenseName, licenseUrl]));
  return {
    photos: Object.entries(manifest)
      .map(([taxon, { creator, licenseName, sourcePage }]) => ({ animal: names[taxon] ?? taxon, creator, licence: licenseName, source: sourcePage }))
      .sort((a, b) => a.animal.localeCompare(b.animal, locale)),
    licences: [...licences].map(([name, url]) => ({ name, url })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}
