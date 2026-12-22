import type { SVGProps } from 'react';

/** Animaux illustrés : les familles courantes, puis une image neutre par classe. */
export type SilhouetteKind =
  | 'dog'
  | 'cat'
  | 'rabbit'
  | 'horse'
  | 'pig'
  | 'ruminant'
  | 'rodent'
  | 'mammal'
  | 'bird'
  | 'reptile'
  | 'snake'
  | 'turtle'
  | 'amphibian'
  | 'salamander'
  | 'fish'
  | 'invertebrate'
  | 'spider'
  | 'scorpion'
  | 'snail'
  | 'other';

/** Groupes de l'API (`group` d'une espèce) → dessin. Absent : la classe décide. */
const GROUP_KINDS: Record<string, SilhouetteKind> = {
  dog: 'dog',
  cat: 'cat',
  rabbit: 'rabbit',
  horse: 'horse',
  pig: 'pig',
  livestock: 'ruminant',
  rodent: 'rodent',
  snake: 'snake',
  turtle: 'turtle',
  frog: 'amphibian',
  salamander: 'salamander',
  spider: 'spider',
  scorpion: 'scorpion',
  snail: 'snail',
  shrimp: 'other',
};

const CLASS_KINDS: Array<[RegExp, SilhouetteKind]> = [
  [/^(testudines|tortue|turtle)/, 'turtle'],
  [/^(serpent|snake)/, 'snake'],
  [/^(reptil|squamata|crocodylia|lézard|lizard)/, 'reptile'],
  [/^(aves|bird|oiseau)/, 'bird'],
  [/^(mammal|mammif)/, 'mammal'],
  [/^(amphibi|anura|frog|grenouille)/, 'amphibian'],
  [/^caudata/, 'salamander'],
  [/^(actinopterygii|chondrichthyes|sarcopterygii|fish|poisson|pisces)/, 'fish'],
  [/^(arachnid|araign|spider)/, 'spider'],
  [/^gastropoda/, 'snail'],
  [/^(insect|invert)/, 'invertebrate'],
];

/**
 * Silhouette d'un animal, d'après la première valeur reconnue : groupe de l'API (« dog »,
 * « snake »), classe GBIF (« Reptilia ») ou catégorie de l'app (« oiseau »), du plus précis au plus
 * général. Inconnu → `other` (feuille) : jamais le dessin d'un autre animal.
 */
export function silhouetteKindOf(...values: Array<string | null | undefined>): SilhouetteKind {
  for (const value of values) {
    const v = (value ?? '').trim().toLowerCase();
    const kind = GROUP_KINDS[v] ?? CLASS_KINDS.find(([pattern]) => pattern.test(v))?.[1];
    if (kind) return kind;
  }
  return 'other';
}

export interface AnimalSilhouetteProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  kind: SilhouetteKind;
  /** Taille en px (carré). Défaut 48. */
  size?: number;
  /**
   * Texte alternatif. Absent → décoratif (`aria-hidden`). Présent → `role="img"` + `<title>`.
   * La vignette d'un animal sans photo est décorative : son nom est déjà écrit à côté.
   */
  title?: string;
}

/* Tracés 48 × 48, trait 1,5 px, extrémités arrondies : planche au trait, sans aplat. */
const PATHS: Record<SilhouetteKind, string[]> = {
  // Gecko vu de dessus : tête, corps fusiforme, quatre pattes à doigts, queue enroulée.
  reptile: [
    'M24 5.5c2.2 0 3.6 2 3.6 4.4 0 2.3-1.5 4.1-3.6 4.1s-3.6-1.8-3.6-4.1c0-2.4 1.4-4.4 3.6-4.4Z',
    'M24 14c-2.6 3.2-3 11.2 0 16.5 3-5.3 2.6-13.3 0-16.5Z',
    'M24 30.5c.2 5.4-2.8 9.6-7.6 9.9-3.6.2-5.4-2.6-3.6-4.6 1.4-1.5 3.8-.8 3.9 1',
    'M21.8 18.5 16 15.2m0 0-1.4-2.6m1.4 2.6-2.9-.2',
    'M26.2 18.5 32 15.2m0 0 1.4-2.6M32 15.2l2.9-.2',
    'M21.9 26.5 16.2 30m0 0-2.8-.4m2.8.4-.6 2.9',
    'M26.1 26.5 31.8 30m0 0 2.8-.4m-2.8.4.6 2.9',
  ],
  // Oiseau perché de profil : tête, bec, corps, aile, queue, pattes sur une branche.
  bird: [
    'M17.5 9.5a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z',
    'M12.7 13.4 7.5 15l5.3 1.4',
    'M14.6 19.2c-.4 7.4 5.4 12.4 13.6 11.6l12.3 3.2-5.2-6.4c-1.7-6.2-7.6-10.4-14.2-9.6',
    'M20.5 23.2c3.4 4 8 5.5 13.3 4.8',
    'M24.5 31.4V38m4-6.8V38',
    'M16 38h22',
  ],
  // Lapin assis de profil : longues oreilles, tête, corps, queue en pompon.
  rabbit: [
    'M30.6 13.6c-1.8-4.6-1.4-8.6.9-9.6 2.3 1 2.8 5.2 1.4 9.6',
    'M32.5 12.6a5.6 5.6 0 1 1-4.2 10.2',
    'M29.4 22.5c-1.6-1.2-4.2-1.7-7-1.4-6.6.7-10.7 6-9.6 11.6.6 3.2 2.7 5.3 5.7 5.3H33c.8 0 1.4-.7 1.2-1.5-.6-2.5-2.3-4-4.4-4.5',
    'M12.6 30.4a2.2 2.2 0 1 1-1.1-4.1',
    'M23.5 38c.4-2.6 2.4-4.3 4.6-4.3',
  ],
  // Grenouille de face : yeux saillants, bouche, pattes repliées.
  amphibian: [
    'M12.5 29.5c0-7 5.1-11.8 11.5-11.8s11.5 4.8 11.5 11.8c0 4.6-4.9 7.2-11.5 7.2s-11.5-2.6-11.5-7.2Z',
    'M18 13.2a3.6 3.6 0 1 1 0 7.2 3.6 3.6 0 0 1 0-7.2ZM30 13.2a3.6 3.6 0 1 1 0 7.2 3.6 3.6 0 0 1 0-7.2Z',
    'M19.5 27c2.9 2.1 6.1 2.1 9 0',
    'M13 31.5c-4 1.6-5.4 5.7-2.3 7.2h6.8M35 31.5c4 1.6 5.4 5.7 2.3 7.2h-6.8',
    'M20 36.4v3.6m8-3.6v3.6',
  ],
  // Poisson de profil : corps en amande, nageoires, ouïe, queue fourchue.
  fish: [
    'M7.5 24c5.4-8.4 19-9.6 27.5 0-8.5 9.6-22.1 8.4-27.5 0Z',
    'M35 24l8.5-7.5c-1 5-1 10 0 15L35 24Z',
    'M17.5 18.3c1.8 3.6 1.8 7.8 0 11.4',
    'M21 16.3c2.4-3.4 6.3-4.3 9.3-2.1',
    'M22.5 31.4c1.4 2.2 3.6 2.9 5.6 2.1',
  ],
  // Insecte vu de dessus : tête, thorax, abdomen, six pattes coudées, antennes.
  invertebrate: [
    'M24 8.2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6Z',
    'M24 14.2c2.1 0 3.5 1.6 3.5 3.6S26.1 21.4 24 21.4s-3.5-1.6-3.5-3.6 1.4-3.6 3.5-3.6Z',
    'M24 21.8c3.6 0 6.2 3.8 6.2 9s-2.6 9.4-6.2 9.4-6.2-4.2-6.2-9.4 2.6-9 6.2-9Z',
    'M20.8 16.2 15 12.8l-1.6-4M27.2 16.2l5.8-3.4 1.6-4',
    'M20.6 18.6 13.4 20l-3 3.2M27.4 18.6l7.2 1.4 3 3.2',
    'M21 20.8l-5.2 6.2-.8 5.6M27 20.8l5.2 6.2.8 5.6',
    'M23 8.6c-1.4-2.8-3.8-4.2-6.6-4.2M25 8.6c1.4-2.8 3.8-4.2 6.6-4.2',
  ],
  // Chat de face : oreilles pointues, moustaches.
  cat: [
    'M15.2 17.4 14 7.6l6 4.1a10.8 10.8 0 0 1 8 0l6-4.1-1.2 9.8c1.5 1.8 2.3 4 2.3 6.4 0 6.4-5 10.6-11.1 10.6S12.9 30.2 12.9 23.8c0-2.4.8-4.6 2.3-6.4Z',
    'M22.6 26.8h2.8L24 28.4l-1.4-1.6Z',
    'M24 28.4c0 1.8-2.4 2.4-3.6 1M24 28.4c0 1.8 2.4 2.4 3.6 1',
    'M12.4 25.4 6.6 24M12.6 28.6l-5.4 1.2M35.6 25.4l5.8-1.4M35.4 28.6l5.4 1.2',
  ],
  // Chien de face : oreilles tombantes, truffe.
  dog: [
    'M16 13.2c2.2-2.3 5-3.4 8-3.4s5.8 1.1 8 3.4c1.6 2 2 5.4 1.9 9-.2 7-4.3 14.6-9.9 14.6s-9.7-7.6-9.9-14.6c-.1-3.6.3-7 1.9-9Z',
    'M16 13.2c-3.6-.6-6.6 1.4-7.8 5.6-1 3.6-1.2 8.2.4 10.4 2.4 1.8 5-1.4 5.6-5.8',
    'M32 13.2c3.6-.6 6.6 1.4 7.8 5.6 1 3.6 1.2 8.2-.4 10.4-2.4 1.8-5-1.4-5.6-5.8',
    'M21.4 27.4c0-1.3 1.2-1.9 2.6-1.9s2.6.6 2.6 1.9c0 1.2-1.4 2.2-2.6 2.2s-2.6-1-2.6-2.2Z',
    'M24 29.6v1.8m0 0c-.8 1.6-2.8 1.8-4 .8m4-.8c.8 1.6 2.8 1.8 4 .8',
  ],
  // Cheval de profil : tête, crinière, encolure.
  horse: [
    'M27.6 12.2 27 6.4l4.2 4.2c5 3 8.3 9 9.2 16.4.6 5 .5 9.8-.2 14',
    'M27.6 12.2c-3.4 1.6-6 4.4-7.8 8.2l-9 7.6c-1.8 1.6-2.3 3.6-1.3 5.3 1.2 2.2 4 2.7 6.4 1.4l5.4-3.1c2.6.4 4.7-.4 6.3-2.2',
    'M27.6 29.4c-.4 5-2.4 8.6-5.8 11.6',
    'M31.2 10.6c-1 2.6-.6 4.6 1.2 6.4-1.2 2.4-.8 4.6 1 6.6-1 2.6-.6 4.8 1.2 6.8-.8 2.2-.6 4 .4 5.8',
    'M13.6 32.6c1.2.2 2.2-.1 3-1',
  ],
  // Rongeur de profil : corps rond, moustaches.
  rodent: [
    'M12.8 34.6c-3.6-1.6-5.6-4-6-6.6-.2-1.6.7-2.6 2-3.4 2.2-5.6 6.4-8.8 12.2-9.6 11.2-1.4 18.8 4.8 19 13.2.1 4-2 6.4-5.6 6.4H12.8Z',
    'M17.4 15.8c-1.6-3.6-.2-6.4 2.8-6.6 3-.1 4.8 2.4 3.8 5.6',
    'M7.6 25.4l-1.4 1.4',
    'M14.2 28.6 5 31.2M14.2 26.4 6.4 22',
    'M17.6 34.6c-.2-2.2.8-3.8 2.8-4.6',
    'M30.4 34.6c-1.6-3.6.2-8 4.4-8.6',
    'M40 28.4c2 .2 3 1.2 3 2.8',
  ],
  // Ruminant de face : cornes, oreilles, mufle.
  ruminant: [
    'M17 15.6c-4.6.4-8-2-8.2-6.4M31 15.6c4.6.4 8-2 8.2-6.4',
    'M16.6 18.4c-3.4-1.4-7-.8-9.4 1.6 2.2 3.2 5.6 4.2 9.2 2.8M31.4 18.4c3.4-1.4 7-.8 9.4 1.6-2.2 3.2-5.6 4.2-9.2 2.8',
    'M17 15.6c4.4-2.4 9.6-2.4 14 0 .8 4.6.4 9.4-1 14.2.6 5.4-1.8 9-6 9s-6.6-3.6-6-9c-1.4-4.8-1.8-9.6-1-14.2Z',
    'M18 29.8c3.8-2 8.2-2 12 0',
  ],
  // Cochon de face : groin.
  pig: [
    'M14.6 16c-1.2-3-3.4-5-6.6-6 .2 4.6 1.6 8.2 4.2 10.8M33.4 16c1.2-3 3.4-5 6.6-6-.2 4.6-1.6 8.2-4.2 10.8',
    'M24 12.6c7 0 12.2 5 12.2 12.2S31 37.4 24 37.4s-12.2-5.4-12.2-12.6S17 12.6 24 12.6Z',
    'M24 25c3.2 0 5.4 1.6 5.4 4s-2.2 4-5.4 4-5.4-1.6-5.4-4 2.2-4 5.4-4Z',
  ],
  // Mammifère sans dessin propre : une empreinte, qui n'en désigne aucun autre.
  mammal: [
    'M24 23.4c5 0 9.4 5 9.4 9.6 0 3-2.2 4.6-4.8 4.6-1.8 0-2.8-.8-4.6-.8s-2.8.8-4.6.8c-2.6 0-4.8-1.6-4.8-4.6 0-4.6 4.4-9.6 9.4-9.6Z',
    'M18.8 9.4c2 0 3.4 2.2 3.4 5s-1.4 5-3.4 5-3.4-2.2-3.4-5 1.4-5 3.4-5ZM29.2 9.4c2 0 3.4 2.2 3.4 5s-1.4 5-3.4 5-3.4-2.2-3.4-5 1.4-5 3.4-5Z',
    'M10.6 18.2c1.8-.5 3.6 1.2 4.3 3.6s-.1 4.7-1.9 5.2-3.6-1.2-4.3-3.6.1-4.7 1.9-5.2ZM37.4 18.2c-1.8-.5-3.6 1.2-4.3 3.6s.1 4.7 1.9 5.2 3.6-1.2 4.3-3.6-.1-4.7-1.9-5.2Z',
  ],
  // Serpent lové.
  snake: [
    'M33.4 14.6c2.8-.2 5.6-1.6 6.6-3.6-1.2-2.8-4.6-4-8.2-3.4-3.6.5-5.8 2.6-5.8 5.6 0 3.2 2.6 4.6 5.4 6 3 1.5 4.6 3 4.6 5.2 0 3-3.4 4.4-8.8 4.4-7 0-15 .6-15 5.2 0 4.2 7 5.6 14.6 5.6 6.8 0 12.4-1.2 15.2-4.4',
    'M33.4 14.6c-1.6.1-2.4-.5-2.4-1.4 0-1.3 1.4-1.9 3-2',
    'M33.4 14.6c-.2 1.4.8 2.3 2.6 3.1 4 1.9 5.8 4 5.8 7 0 5.2-5 8-13.8 8-4.2 0-7 .2-8.6.8',
    'M40 11l3.2.4',
  ],
  // Tortue de profil : carapace, tête, pattes.
  turtle: [
    'M9.4 29.6c.4-8.2 6-13.8 14-13.8s13.6 5.6 14 13.8H9.4Z',
    'M37 26.4c.8-3.4 2.6-5.2 5-4.8 2.2.4 3 2.4 2.2 4.4-.8 2.2-3 3.4-6.8 3.6',
    'M13.2 29.6c-.6 2.4-1.4 4.2-2.6 5.6h4.6c1-1.4 1.8-3.2 2.2-5.6M29.4 29.6c.4 2.4 1.2 4.2 2.2 5.6h4.6c-1.2-1.4-2-3.2-2.6-5.6',
    'M9.4 29.6 5.6 31',
    'M17 29.4l2.4-7.4h8l2.4 7.4M19.4 22l-3.2-4.2M27.4 22l3.2-4.2',
  ],
  // Salamandre vue de dessus.
  salamander: [
    'M34.6 7.2c2.8-.6 5 .8 5.2 3.2.2 2.6-1.8 4.8-4.8 5.4-3 .7-4.4 2.2-4.2 4.6.3 3.8-.6 7-3.4 9.2-3 2.4-6.8 2-9.6 4.2-2.6 2-4 4.6-4.2 7.8-2-4.4-1.4-8.8 2-12.2 2.8-2.8 6-3 8-5.4 1.8-2.2 1.6-4.6 2.2-7.6.8-4.6 4-8.4 8.8-9.2Z',
    'M26.2 15.2l-4.6-1.8-2.2 1.8m2.2-1.8-1-2.2',
    'M31 21l5 1.6 1.8 2.4m-1.8-2.4 2.8-.6',
    'M18.8 26.2l-3.6-3.4-2.8.6m2.8-.6-.2-2.8',
    'M25.6 31.2l2.6 4.2 2.8.6m-2.8-.6-.8 2.6',
  ],
  // Araignée vue de dessus : huit pattes.
  spider: [
    'M24 15.4c2.2 0 3.8 1.6 3.8 3.8S26.2 23 24 23s-3.8-1.6-3.8-3.8 1.6-3.8 3.8-3.8Z',
    'M24 23c4 0 6.8 3.2 6.8 7.4S28 38 24 38s-6.8-3.4-6.8-7.6S20 23 24 23Z',
    'M20.6 17.2l-6-3.6L13 7M27.4 17.2l6-3.6L35 7',
    'M20.2 19l-8.8-1.4L7 12.8M27.8 19l8.8-1.4 4.4-4.8',
    'M20.6 21l-8.8 3.2-4 6.6M27.4 21l8.8 3.2 4 6.6',
    'M21.4 22.2l-7.2 7-2 9M26.6 22.2l7.2 7 2 9',
  ],
  // Scorpion : pinces, queue relevée.
  scorpion: [
    'M20.4 24.2c0-3 1.6-5.2 3.6-5.2s3.6 2.2 3.6 5.2v6.4c0 2.4-1.6 4-3.6 4s-3.6-1.6-3.6-4v-6.4Z',
    'M20.4 27.4h7.2M20.4 30.6h7.2',
    'M21.4 20.2l-5.8-2.6-1.4-4.6c-2.6-.4-4.2-2-4.4-4.8 1.8.2 3 .8 3.8 1.8.2-1.6 1-2.8 2.6-3.6 1.4 2.6 1.2 5-.6 6.6M26.6 20.2l5.8-2.6 1.4-4.6c2.6-.4 4.2-2 4.4-4.8-1.8.2-3 .8-3.8 1.8-.2-1.6-1-2.8-2.6-3.6-1.4 2.6-1.2 5 .6 6.6',
    'M20.4 25l-6-.6-2.8 2.8M20.4 28.4l-6.2 1.4-2.2 3.6M20.8 31.8l-4.8 2.8-1 3.6M27.6 25l6-.6 2.8 2.8M27.6 28.4l6.2 1.4 2.2 3.6',
    'M24 34.6c.4 4.6 3 7 6.8 6.8 3.6-.2 5.4-2.6 4.8-5.4l2.2 1.6',
  ],
  // Escargot de profil.
  snail: [
    'M6 37.6h29.6c4.4 0 6.8-2.6 6.8-7 0-3.8-.8-7-2.4-9.8',
    'M25.6 13.2c6 0 10.2 4.8 10.2 11s-4.4 11-10.6 11-10-4-10-9 3.6-8.4 8.2-8.4c4 0 6.8 2.6 6.8 6s-2.2 5.6-5 5.6-4.4-1.8-4.4-4 1.4-3.4 3-3.4',
    'M15.4 28c-2.6 4.8-5.6 8-9.4 9.6',
    'M40 20.8l-3-6M40 20.8l4-5.2',
  ],
  // Inconnu : feuille (la marque), sans connotation d'espèce.
  other: [
    'M10 38c-1-15.8 10-29 30-29.5.8 19.6-12.8 30.8-30 29.5Z',
    'M10 38 32 16',
    'M20.2 27.8h8.4M25.8 22.2v-7.4',
  ],
};

/** Petits aplats indispensables à la lecture (yeux). */
const DOTS: Partial<Record<SilhouetteKind, Array<[number, number, number]>>> = {
  bird: [[18.6, 13.6, 0.9]],
  rabbit: [[33.6, 16.8, 0.9]],
  amphibian: [
    [18, 16.8, 1.1],
    [30, 16.8, 1.1],
  ],
  fish: [[12.8, 22.6, 1]],
  cat: [
    [19.4, 22.6, 1.1],
    [28.6, 22.6, 1.1],
  ],
  dog: [
    [19.6, 20.6, 1.1],
    [28.4, 20.6, 1.1],
  ],
  horse: [
    [23.6, 18.8, 1.1],
    [12.6, 29.2, 0.8],
  ],
  rodent: [
    [14.2, 22.8, 1.1],
  ],
  ruminant: [
    [20, 22, 1.1],
    [28, 22, 1.1],
    [22, 33.4, 0.8],
    [26, 33.4, 0.8],
  ],
  pig: [
    [18.4, 21.4, 1.1],
    [29.6, 21.4, 1.1],
    [22.2, 29, 0.9],
    [25.8, 29, 0.9],
  ],
  snake: [
    [35.6, 9.8, 0.9],
  ],
  turtle: [
    [41.6, 24.4, 0.9],
  ],
  salamander: [
    [35.4, 10, 0.8],
    [37.2, 12.4, 0.8],
  ],
  spider: [
    [22.7, 17.8, 0.7],
    [25.3, 17.8, 0.7],
  ],
  snail: [
    [36.8, 13.6, 0.9],
    [44.2, 14.8, 0.9],
  ],
};

/**
 * Silhouette au trait d'une classe animale — l'image par défaut d'un animal sans photo et
 * l'illustration des catégories. Hérite de `currentColor` (utiliser `text-ink-2` / `text-ink-3`).
 * Remplace les vignettes « dégradé + initiale ».
 *
 * @example <AnimalSilhouette kind={silhouetteKindOf(species.group, species.class)} size={64} className="text-ink-3" />
 */
export default function AnimalSilhouette({ kind, size = 48, title, strokeWidth = 1.5, ...props }: AnimalSilhouetteProps) {
  const labelled = title ? { role: 'img' as const } : { 'aria-hidden': true as const };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      data-kind={kind}
      {...labelled}
      {...props}
    >
      {title ? <title>{title}</title> : null}
      {PATHS[kind].map((d) => (
        <path key={d} d={d} vectorEffect="non-scaling-stroke" />
      ))}
      {(DOTS[kind] ?? []).map(([cx, cy, r]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill="currentColor" stroke="none" />
      ))}
    </svg>
  );
}

export { AnimalSilhouette };
