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
export const FRAME_MESSAGES = [
  // `attribution.publicDomain` : crédit des photos.
  'attribution.publicDomain', 'common', 'emailVerification', 'errors', 'footer', 'home', 'learnNav', 'nav', 'offline.pageText', 'offline.pageTitle', 'settings.themeTitle', 'settings.themeDescription', 'settings.themeSystem', 'settings.themeLight', 'settings.themeNatural', 'settings.themeDark', 'settings.themeToggle',
  // Bandeau du compte : conditions mises à jour et mots laissés par l'écran précédent (`lib/flash.ts`).
  'terms', 'account.deletedNotice', 'account.deletedNoticeGuest', 'account.languageNotSaved', 'account.languageSaved', 'account.switchedElsewhere',
  'animals.remove.done', 'guest.claimed', 'guest.parkedNotice', 'guest.parkedNoticeNamed',
];

/** Accueil et pages publiques. */
export const MARKETING_MESSAGES = ['guest.startError', 'guest.startTooMany', 'landing.search'];

/** Page publique d'un animal. */
export const ANIMAL_PUBLIC_MESSAGES = ['animalPublic', 'animals.female', 'animals.male', 'apiErrors', 'guest.entryTry', 'publicLink'];

/** Demande de suppression de compte. */
export const ACCOUNT_DELETION_MESSAGES = ['account', 'apiErrors', 'auth'];

/** Page de la personne qui garde les animaux. */
export const GARDE_MESSAGES = ['animalPublic.kinds', 'careGuest'];

/** Formulaire vétérinaire : ses textes ne sont pas nécessaires sur le lien de garde. */
export const VACCINATION_MESSAGES = ['vaccinationVisit', 'healthSpace', 'animals.vaccinations', 'animals.vetAppointments', 'animals.measurements', 'animals.healthRecordType', 'animals.healthRecordTypes', 'animals.healthRecordTitle', 'animals.healthRecordNotes', 'animals.medications', 'carnetPrint.type'];

/** Connexion, inscription, mot de passe, vérification d'e-mail, sauvegarde. */
export const AUTH_MESSAGES = ['account', 'apiErrors', 'auth', 'authFrame', 'emailChange', 'guest', 'landing.photos', 'sessions'];

/**
 * Sections de l'app qui ont des textes à elles, chacune les ajoutant dans son layout (`RouteMessages`).
 * La clé est le dossier sous `(app)`. Envoyés à toute l'app, ces textes triplaient le poids du HTML
 * de Mes animaux et d'Aujourd'hui.
 */
export const APP_SECTION_MESSAGES: Record<string, string[]> = {
  communaute: ['community'],
  dangers: ['dangers'],
  especes: ['species'],
  guides: ['dangers', 'guides', 'habitatStudio', 'species', 'store.buy'],
  habitat: ['habitatStudio', 'store.buy'],
  jeu: ['dangerGame', 'dangers', 'habitatGame', 'habitatStudio', 'whoAmI'],
  magasin: ['store'],
  veterinaires: ['vetDirectory'],
  'mes-animaux': ['photoCover'],
  'mes-animaux/[id]': ['healthSpace', 'vaccinationVisit', 'dangers.link', 'guides.open', 'habitatStudio.checklist', 'habitatStudio.items', 'habitatStudio.units', 'species', 'store.buy'],
  parametres: ['vaccinationVisit', 'auth', 'emailChange', 'grade', 'subscription', 'settings'],
  species: ['dangers', 'guides', 'habitatStudio.checklist', 'habitatStudio.items', 'habitatStudio.units', 'species', 'store.buy'],
};

/** Absents du socle de l'app : rendus par le serveur, ou ajoutés par la section qui les lit. */
const SERVER_ONLY = ['accessibility', 'dangersData', 'landing', 'legal', 'seo', 'transparency'];
const SECTION_ONLY = new Set(Object.values(APP_SECTION_MESSAGES).flat().filter((name) => !name.includes('.')));

/** Socle de l'application : ce que lisent son cadre et les écrans de tous les jours. */
export function appMessageNames(all: AbstractIntlMessages): string[] {
  const common = Object.keys(all).filter((name) => !SERVER_ONLY.includes(name) && !SECTION_ONLY.has(name) && !FRAME_MESSAGES.includes(name));
  // `species.law` : rappel des règles sur la liste des animaux.
  return [...common, 'landing.photos', 'landing.search.results', 'species.law'];
}

/** Garde les espaces de noms demandés (`auth`) ou une de leurs parties (`landing.photos`, `animals.remove.done`). */
export function pickMessages(all: AbstractIntlMessages, names: string[]): AbstractIntlMessages {
  const picked: AbstractIntlMessages = {};
  for (const name of names) {
    const parts = name.split('.');
    const value = parts.reduce<AbstractIntlMessages | string | undefined>((node, part) => (typeof node === 'object' ? node[part] : undefined), all);
    if (value === undefined) continue;
    let target = picked;
    for (const part of parts.slice(0, -1)) target = target[part] = { ...(target[part] as AbstractIntlMessages | undefined) };
    target[parts[parts.length - 1]] = value;
  }
  return picked;
}
