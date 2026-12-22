import type { AbstractIntlMessages } from 'next-intl';

/**
 * Textes envoyés au navigateur, par groupe de routes. Le catalogue entier pèse 50 Ko compressés :
 * le joindre à chaque page alourdissait surtout la première visite, dont les textes sont déjà rendus
 * par le serveur. Le layout racine envoie `FRAME_MESSAGES` ; chaque groupe ajoute les siens avec
 * `RouteMessages`. L'app mobile n'est pas concernée : elle embarque un fichier complet par langue.
 *
 * `src/lib/__tests__/route-messages.test.tsx` suit les imports des composants client et échoue
 * quand l'un d'eux lit un texte absent de ces listes.
 */

/** Cadre du site (en-tête, session, pied), erreurs et page 404 : présents partout. */
export const FRAME_MESSAGES = ['common', 'emailVerification', 'errors', 'footer', 'home', 'learnNav', 'nav', 'offline.pageText', 'offline.pageTitle', 'settings'];

/** Accueil et pages publiques. */
export const MARKETING_MESSAGES = ['landing.search'];

/** Page publique d'un animal. */
export const ANIMAL_PUBLIC_MESSAGES = ['animalPublic', 'animals.female', 'animals.male', 'apiErrors', 'guest.entryTry', 'publicLink'];

/** Demande de suppression de compte. */
export const ACCOUNT_DELETION_MESSAGES = ['account', 'apiErrors'];

/** Connexion, inscription, mot de passe, vérification d'e-mail, sauvegarde. */
export const AUTH_MESSAGES = ['account', 'apiErrors', 'auth', 'authFrame', 'guest', 'landing.photos', 'sessions'];

/** L'application reçoit tout le reste, sauf ces textes rendus par le serveur. */
const SERVER_ONLY = ['accessibility', 'dangersData', 'landing', 'legal', 'seo', 'transparency'];

export function appMessageNames(all: AbstractIntlMessages): string[] {
  return [...Object.keys(all).filter((name) => !SERVER_ONLY.includes(name) && !FRAME_MESSAGES.includes(name)), 'landing.photos'];
}

/** Garde les espaces de noms demandés (`auth`) ou une de leurs parties (`landing.photos`). */
export function pickMessages(all: AbstractIntlMessages, names: string[]): AbstractIntlMessages {
  const picked: AbstractIntlMessages = {};
  for (const name of names) {
    const [namespace, part] = name.split('.');
    const source = all[namespace];
    if (source === undefined) continue;
    if (!part) picked[namespace] = source;
    else if (typeof source === 'object' && source[part] !== undefined) {
      picked[namespace] = { ...(picked[namespace] as AbstractIntlMessages | undefined), [part]: source[part] };
    }
  }
  return picked;
}
