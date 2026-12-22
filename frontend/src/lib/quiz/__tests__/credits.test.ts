import { quizPhotoCredits } from '../credits';
import { QUIZ_LOCALES } from '../content';
import manifest from '../image-assets.json';

describe('crédits des photos du quiz', () => {
  it.each(QUIZ_LOCALES)('nomme chaque photo, son auteur, sa licence et sa source en %s', async (locale) => {
    const { photos, licences } = await quizPhotoCredits(locale);
    expect(photos).toHaveLength(Object.keys(manifest).length);
    const linked = new Set(licences.map(({ name }) => name));
    const faulty = photos.filter(
      ({ animal, creator, licence, source }) => !animal || !creator || !linked.has(licence) || !/^https:\/\/(?:commons\.wikimedia\.org\/wiki\/File:|www\.inaturalist\.org\/observations\/\d+$)/.test(source),
    );
    expect(faulty).toEqual([]);
    expect(licences.every(({ url }) => url.startsWith('https://creativecommons.org/'))).toBe(true);
  });
});
