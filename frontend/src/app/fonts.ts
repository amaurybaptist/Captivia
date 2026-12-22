import { Fraunces, IBM_Plex_Mono, IBM_Plex_Sans } from 'next/font/google';

/*
 * Préchargement limité au sous-ensemble `latin` (fr, en, es, de, it, pt, œ et € compris) :
 * les autres sous-ensembles (latin-ext…) restent déclarés par unicode-range et ne sont
 * téléchargés qu'en cas de besoin — 256 Ko de moins à précharger sur mobile.
 *
 * Polices auto-hébergées au build par next/font (aucune requête vers Google à l'exécution :
 * compatible avec l'export statique mobile et la CSP `font-src 'self'`). Voir docs/DESIGN.md.
 *  - Fraunces : titres et noms latins (variable : opsz automatique, SOFT réglé en CSS).
 *  - IBM Plex Sans : interface et texte courant (variable, graisses 400-600 utilisées).
 *  - IBM Plex Mono : mesures, doses, dates, n° de puce (chiffres tabulaires).
 *
 * Partagées par le layout `[locale]` et par `global-not-found.tsx`, qui rendent chacun leur document.
 */
const fraunces = Fraunces({
  variable: '--font-fraunces',
  subsets: ['latin'],
  style: ['normal'],
  axes: ['opsz', 'SOFT'],
  display: 'swap',
});

/*
 * L'italique (120 Ko) sert aux noms latins et au titre de l'accueil : déclarée à part, sous le même
 * nom de famille, pour ne pas la précharger sur toutes les pages. Le navigateur la demande dès
 * qu'un texte en italique s'affiche.
 */
const frauncesItalic = Fraunces({
  variable: '--font-fraunces-italic',
  subsets: ['latin'],
  style: ['italic'],
  axes: ['opsz', 'SOFT'],
  display: 'swap',
  preload: false,
});

const plexSans = IBM_Plex_Sans({
  variable: '--font-plex-sans',
  subsets: ['latin'],
  display: 'swap',
});

const plexMono = IBM_Plex_Mono({
  variable: '--font-plex-mono',
  subsets: ['latin'],
  weight: ['400', '500'],
  display: 'swap',
  preload: false,
});

/** Classes à poser sur `<html>` : elles déclarent les trois variables de police. */
export const fontVariables = `${fraunces.variable} ${frauncesItalic.variable} ${plexSans.variable} ${plexMono.variable}`;

/** Classes du `<body>`, communes aux deux documents. */
export const bodyClasses = 'min-h-screen flex flex-col w-full bg-paper text-ink font-sans antialiased';
