import type { AbstractIntlMessages } from 'next-intl';

/** Textes des composants client du cadre du site (en-tête, session, pied) et de la page 404. */
const FRAME_NAMESPACES = ['common', 'emailVerification', 'errors', 'footer', 'home', 'learnNav', 'nav', 'settings'];

/**
 * Seuls textes envoyés au navigateur par la 404 : elle n'affiche que le cadre, et tous les textes de
 * l'app pèseraient bien plus que la page.
 */
export function frameMessages(all: AbstractIntlMessages): AbstractIntlMessages {
  return Object.fromEntries(FRAME_NAMESPACES.filter((name) => name in all).map((name) => [name, all[name]]));
}
