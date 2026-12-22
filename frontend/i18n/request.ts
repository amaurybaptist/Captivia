import { getRequestConfig } from 'next-intl/server';
import { spaceFrenchMessages } from './french-spacing';
import { routing } from './routing';

export default getRequestConfig(async ({ requestLocale }) => {
  // This typically corresponds to the `[locale]` segment
  let locale = await requestLocale;

  // Ensure that a valid locale is used
  if (!locale || !routing.locales.includes(locale as typeof routing.locales[number])) {
    locale = routing.defaultLocale;
  }

  const messages = (await import(`../messages/${locale}.json`)).default;
  // Posé ici plutôt que dans fr.json : personne n'a à y penser en écrivant un texte.
  return { locale, messages: locale === 'fr' ? spaceFrenchMessages(messages) : messages };
});
