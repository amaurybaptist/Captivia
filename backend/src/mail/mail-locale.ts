/** Langues de l'interface (frontend/i18n/routing.ts), donc des e-mails et des liens qu'ils portent. */
export const APP_LOCALES = ['fr', 'en', 'es', 'de', 'it', 'pt'] as const;

export type MailLocale = (typeof APP_LOCALES)[number];

/** `de`, `de-AT`, `DE_ch` → `de` ; inconnue ou absente → null. */
function knownLocale(locale?: string | null): MailLocale | null {
  const base = (locale ?? '').trim().toLowerCase().split(/[-_]/)[0];
  return (APP_LOCALES as readonly string[]).includes(base)
    ? (base as MailLocale)
    : null;
}

/** Langue d'un e-mail ; l'anglais sert de repli à une langue inconnue. */
export function resolveMailLocale(locale?: string | null): MailLocale {
  return knownLocale(locale) ?? 'en';
}

/** URL publique du site, sans barre finale. */
export function frontendBaseUrl(): string {
  return (process.env.FRONTEND_URL || 'http://localhost:3000').replace(
    /\/+$/,
    '',
  );
}

/**
 * Lien vers une page du site dans la langue du compte. Le préfixe est toujours écrit, « /fr »
 * compris : sans lui, le site choisirait la langue du dernier visiteur de l'appareil. Une langue
 * inconnue ne donne aucun préfixe (le site décide).
 */
export function localizedUrl(path: string, locale?: string | null): string {
  const lang = knownLocale(locale);
  return `${frontendBaseUrl()}${lang ? `/${lang}` : ''}${path}`;
}
