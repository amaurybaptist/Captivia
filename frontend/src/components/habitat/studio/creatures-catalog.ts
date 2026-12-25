/**
 * Silhouettes des espèces du catalogue : quelques corps paramétrés (poisson, lézard, oiseau, rongeur, quadrupède…)
 * habillés de deux ou trois teintes. Des repères de taille et d'allure, pas des planches d'identification.
 * L'animal regarde vers +x, posé au sol en y = 0 ; la longueur est celle du corps, sans la queue des mammifères.
 */
import { Vector3 } from 'three';
import { Mesher, mix, noise, rgb, type Rgb } from './geometry';

export type Look = [family: Family, base: string, second: string, belly?: string, options?: Options];
type Family = 'fish' | 'lizard' | 'snake' | 'frog' | 'newt' | 'turtle' | 'tortoise' | 'spider' | 'scorpion' | 'roach' | 'snail' | 'millipede' | 'crab' | 'shrimp' | 'mantis' | 'leaf' | 'rodent' | 'rabbit' | 'beast' | 'wallaby' | 'bird';
export interface Options {
  /** Motif : bandes en travers, rayures en long, taches. */
  mark?: 'bars' | 'stripes' | 'spots';
  /** Hauteur du corps (poisson), épaisseur (serpent, lézard), en part de la longueur. */
  body?: number;
  tail?: number;
  /** Longueur des pattes et du cou, en part de la longueur. */
  leg?: number;
  neck?: number;
  ear?: number;
  crest?: string;
  beak?: 'seed' | 'hook' | 'duck' | 'long' | 'giant' | 'short';
  bill?: string;
  head?: string;
  horns?: boolean;
  wool?: boolean;
  mane?: boolean;
}

const F = (base: string, second: string, belly: string, options: Options = {}): Look => ['fish', base, second, belly, options];
const B = (base: string, wing: string, belly: string, options: Options = {}): Look => ['bird', base, wing, belly, options];
const PARROT: Options = { beak: 'hook', tail: 0.42 };

/** Une allure par espèce, ou par genre quand les espèces du catalogue se ressemblent. */
export const LOOKS: Record<string, Look> = {
  // Mammifères
  oryctolagus: ['rabbit', '#8d7358', '#c9b295', '#efe6d6'],
  cavia: ['rodent', '#b9713a', '#f4ead8', '#f4ead8', { ear: 0.05, body: 0.27, mark: 'spots' }],
  mustela: ['beast', '#6a4c33', '#3a2a20', '#d9c5a3', { leg: 0.13, neck: 0.1, tail: 0.34, ear: 0.03, body: 0.075, head: '#e4d3b5' }],
  atelerix: ['rodent', '#8a7a66', '#efe6d4', '#efe6d4', { ear: 0.05, body: 0.3, wool: true }],
  phodopus: ['rodent', '#a0917d', '#5b5046', '#f2ebdf', { ear: 0.045 }],
  micromys: ['rodent', '#c07a3c', '#a5652f', '#f3ead8', { ear: 0.05, tail: 0.95 }],
  monodelphis: ['rodent', '#7f7a74', '#6a5a4a', '#cbbca6', { ear: 0.07, tail: 0.6, body: 0.2 }],
  petaurus: ['rodent', '#8f979b', '#3d4043', '#efe9db', { ear: 0.09, tail: 1.05, body: 0.2, mark: 'stripes' }],
  tamias: ['rodent', '#b07a45', '#3e2f24', '#f0e6d2', { ear: 0.06, tail: 0.75, body: 0.21, mark: 'stripes' }],
  chinchilla: ['rodent', '#8b9096', '#6d7278', '#eeeae2', { ear: 0.15, tail: 0.55, body: 0.32 }],
  meriones: ['rodent', '#b98a55', '#8c6539', '#f1e7d5', { ear: 0.06, tail: 0.85, body: 0.22 }],
  mus: ['rodent', '#d9d2c6', '#c2b8a8', '#f4efe6', { ear: 0.1, tail: 0.9, body: 0.2 }],
  rattus: ['rodent', '#6c655d', '#f1ebe0', '#f1ebe0', { ear: 0.08, tail: 0.85, body: 0.19 }],
  octodon: ['rodent', '#8f6d48', '#6e5236', '#dccbae', { ear: 0.09, tail: 0.7, body: 0.24 }],
  dolichotis: ['beast', '#8d8274', '#5d5349', '#eee5d5', { leg: 0.42, neck: 0.18, ear: 0.13, tail: 0.02, body: 0.15 }],
  hydrochoerus: ['beast', '#8a6440', '#6f4f33', '#a98660', { leg: 0.2, neck: 0.1, ear: 0.04, tail: 0, body: 0.21 }],
  notamacropus: ['wallaby', '#8b7564', '#a4553a', '#e6dccd'],
  dama: ['beast', '#b27a45', '#f0e4cb', '#f3ead6', { leg: 0.5, neck: 0.32, ear: 0.1, tail: 0.12, body: 0.13, mark: 'spots', horns: true }],
  equus_caballus: ['beast', '#7a4a2a', '#2a1d16', '#8a5a36', { leg: 0.52, neck: 0.42, ear: 0.06, tail: 0.34, body: 0.15, mane: true }],
  equus_asinus: ['beast', '#8d8781', '#4c4642', '#e8e1d6', { leg: 0.48, neck: 0.36, ear: 0.16, tail: 0.26, body: 0.15, mane: true }],
  bos: ['beast', '#f0eadf', '#33291f', '#f3eee5', { leg: 0.4, neck: 0.24, ear: 0.08, tail: 0.34, body: 0.19, mark: 'spots', horns: true }],
  ovis: ['beast', '#efe8d8', '#4a4038', '#e6dcc8', { leg: 0.36, neck: 0.2, ear: 0.09, tail: 0.1, body: 0.23, wool: true, head: '#54483d' }],
  capra: ['beast', '#d8c4a4', '#6b4c33', '#efe5d2', { leg: 0.42, neck: 0.28, ear: 0.14, tail: 0.08, body: 0.17, horns: true }],
  vicugna: ['beast', '#e2cda8', '#cdb286', '#ecdcbf', { leg: 0.42, neck: 0.62, ear: 0.09, tail: 0.1, body: 0.2, wool: true }],
  lama: ['beast', '#b08a62', '#efe3cc', '#e8dcc6', { leg: 0.46, neck: 0.66, ear: 0.12, tail: 0.12, body: 0.18, wool: true }],
  sus: ['beast', '#e0a896', '#3f3733', '#e9bbab', { leg: 0.24, neck: 0.12, ear: 0.11, tail: 0.08, body: 0.2, mark: 'spots' }],
  // Oiseaux
  gallus: B('#a5532a', '#7c3a1e', '#c0733c', { leg: 0.24, tail: 0.3, crest: '#c63a2c', beak: 'short', bill: '#d9a441' }),
  anas: B('#8f8a80', '#6d675d', '#cfc8ba', { leg: 0.1, tail: 0.16, beak: 'duck', bill: '#d6b23c', head: '#1f5b40' }),
  anser: B('#f1ede3', '#ded8ca', '#f6f3ec', { leg: 0.16, neck: 0.34, tail: 0.12, beak: 'duck', bill: '#e08a35' }),
  meleagris: B('#4a3a2f', '#6b5140', '#3b2e26', { leg: 0.28, neck: 0.18, tail: 0.32, head: '#b9574c', beak: 'short', bill: '#d8b98a' }),
  chrysolophus_amherstiae: B('#1f5a4a', '#24457a', '#f0ece2', { leg: 0.18, tail: 1.2, head: '#d9d6cc', beak: 'short', bill: '#a7b08a' }),
  chrysolophus_pictus: B('#c2371f', '#274d86', '#c93c22', { leg: 0.18, tail: 1.2, head: '#e2a92c', beak: 'short', bill: '#d9c06a' }),
  pavo: B('#1d4f86', '#8a7a55', '#17405f', { leg: 0.24, neck: 0.26, tail: 1.3, crest: '#2a6a9a', beak: 'short', bill: '#8c8778' }),
  dromaius: B('#5a4a3b', '#6f5d4b', '#7d6b57', { leg: 0.62, neck: 0.5, tail: 0.08, beak: 'short', bill: '#2e2a26', head: '#4a5a66' }),
  struthio: B('#2b2724', '#efe9dc', '#3a3430', { leg: 0.7, neck: 0.62, tail: 0.14, beak: 'short', bill: '#c9a98a', head: '#cbb09a' }),
  columba: B('#8a94a0', '#6c7682', '#a3abb4', { leg: 0.1, tail: 0.3, head: '#4d6a66', beak: 'short', bill: '#4a4642' }),
  coturnix: B('#9a7a52', '#6d5335', '#d8c09a', { leg: 0.12, tail: 0.08, beak: 'short', bill: '#8b7c66', mark: 'spots' }),
  serinus: B('#efcf3e', '#d9b52f', '#f4dc68', { beak: 'seed', bill: '#e3b8a0', tail: 0.36 }),
  lonchura_oryzivora: B('#8a93a3', '#6f7889', '#c5a8a6', { beak: 'seed', bill: '#cf4a48', head: '#1f2226', tail: 0.32 }),
  lonchura_punctulata: B('#84553a', '#6b432d', '#e8dfd0', { beak: 'seed', bill: '#4e4a48', tail: 0.32, mark: 'spots' }),
  lonchura_striata: B('#6a4a36', '#54392a', '#efe6d8', { beak: 'seed', bill: '#5a5552', tail: 0.34 }),
  taeniopygia: B('#9a9a96', '#7f7c77', '#efe9dd', { beak: 'seed', bill: '#dd5a2c', tail: 0.32, head: '#a5a6a4' }),
  chloebia: B('#4f9a48', '#3f7f3c', '#efcf46', { beak: 'seed', bill: '#e4d5c4', head: '#c23a30', tail: 0.38 }),
  cardinalis: B('#c13127', '#9a2a24', '#cf4334', { beak: 'seed', bill: '#e0602c', crest: '#c13127', tail: 0.44 }),
  estrilda: B('#9fb0b8', '#8b9da6', '#a9b6bb', { beak: 'seed', bill: '#a03a3e', tail: 0.34 }),
  emberiza: B('#a5673a', '#7f5230', '#d8b48a', { beak: 'seed', bill: '#6d675f', tail: 0.4 }),
  leiothrix: B('#7c8a52', '#b8662f', '#e2b24a', { beak: 'short', bill: '#d2452f', tail: 0.34 }),
  geopelia: B('#8f8f8c', '#77716a', '#c9ccce', { beak: 'short', bill: '#4b4744', tail: 0.5, mark: 'spots' }),
  streptopelia: B('#e3d2b8', '#cfbb9d', '#ecdfca', { beak: 'short', bill: '#4b4540', tail: 0.42 }),
  melopsittacus: B('#7dbb3f', '#c9b63c', '#8cc84a', { ...PARROT, tail: 0.6, head: '#ecd54a', bill: '#b3a36a', mark: 'bars' }),
  nymphicus: B('#9a9c9c', '#7f8182', '#a9abab', { ...PARROT, tail: 0.62, head: '#efd95a', crest: '#efd95a', bill: '#8d8a85' }),
  agapornis_roseicollis: B('#5aa84a', '#4a9140', '#7cc060', { ...PARROT, tail: 0.24, head: '#e0705c', bill: '#e6d9bf' }),
  agapornis_fischeri: B('#5aa84a', '#4a9140', '#7cc060', { ...PARROT, tail: 0.24, head: '#dd6a2e', bill: '#d2402c' }),
  agapornis_personatus: B('#5aa84a', '#4a9140', '#e6cf4a', { ...PARROT, tail: 0.24, head: '#2d2722', bill: '#cf3a2c' }),
  psittacula_krameri: B('#6fbb4e', '#58a440', '#8fcb68', { ...PARROT, tail: 0.95, bill: '#c8382d' }),
  psittacula_cyanocephala: B('#7cbd4e', '#68a842', '#a2cf68', { ...PARROT, tail: 0.95, head: '#a8486c', bill: '#e0a24a' }),
  neophema: B('#7f9a45', '#3f78b4', '#e6cf4c', { ...PARROT, tail: 0.6, bill: '#5a5752' }),
  neopsephotus: B('#8d7466', '#7a6a72', '#dba3a0', { ...PARROT, tail: 0.6, bill: '#6e655d' }),
  myiopsitta: B('#6aa04a', '#4a7f4a', '#b9bdae', { ...PARROT, tail: 0.62, bill: '#d0a878' }),
  aratinga: B('#efb52c', '#6fa03e', '#e8792c', { ...PARROT, tail: 0.6, bill: '#35302c' }),
  pyrrhura: B('#4f8a42', '#3d7440', '#8a5a4c', { ...PARROT, tail: 0.62, head: '#6d5445', bill: '#4a443e' }),
  poicephalus_senegalus: B('#4c8f45', '#3f7c3c', '#e6b23a', { ...PARROT, tail: 0.26, head: '#6d6f6e', bill: '#4a4743' }),
  poicephalus_meyeri: B('#7a6a55', '#5e5243', '#5fa596', { ...PARROT, tail: 0.26, bill: '#4a4743' }),
  diopsittaca: B('#5a9a40', '#4a8638', '#7cb457', { ...PARROT, tail: 0.62, bill: '#3a3733' }),
  eclectus: B('#3f9a4e', '#33854a', '#4caa58', { ...PARROT, tail: 0.28, bill: '#e6a53a' }),
  psittacus: B('#8f979c', '#7a8287', '#b3b9bc', { ...PARROT, tail: 0.24, bill: '#2c2a28' }),
  amazona_aestiva: B('#4f9a45', '#3f863c', '#6fb058', { ...PARROT, tail: 0.28, head: '#e8cf4c', bill: '#3f3b36' }),
  amazona_albifrons: B('#549c48', '#43883e', '#74b25c', { ...PARROT, tail: 0.26, head: '#c04038', bill: '#e2cf98' }),
  eolophus: B('#d98a94', '#a3a8ad', '#d47f8c', { ...PARROT, tail: 0.34, crest: '#efd0d2', bill: '#e2d9c8' }),
  cacatua_alba: B('#f5f2ea', '#ece7dc', '#f8f6f0', { ...PARROT, tail: 0.32, crest: '#f7f4ee', bill: '#3a3734' }),
  cacatua_galerita: B('#f5f2ea', '#ece7dc', '#f8f6f0', { ...PARROT, tail: 0.32, crest: '#efd23c', bill: '#33302d' }),
  trichoglossus: B('#4fa044', '#3f8a3a', '#dd6a2c', { ...PARROT, tail: 0.52, head: '#3a55a6', bill: '#dc4a2c' }),
  ara_ararauna: B('#2f7fb8', '#256a9f', '#eeb934', { ...PARROT, tail: 1.05, head: '#4a9a7c', bill: '#26231f' }),
  ara_macao: B('#c4302a', '#2f6fae', '#c93a30', { ...PARROT, tail: 1.05, bill: '#e6d8bc' }),
  ara_militaris: B('#5a9a45', '#3f7fa0', '#6fab54', { ...PARROT, tail: 1, head: '#6fa84a', bill: '#2b2824' }),
  ramphastos: B('#22201f', '#1b1a19', '#24211f', { tail: 0.36, head: '#f1ece0', beak: 'giant', bill: '#ea9a2e' }),
  // Poissons
  paracheirodon: F('#5b6a52', '#39b7e6', '#d2413d', { body: 0.22, mark: 'stripes' }),
  hyphessobrycon_herbertaxelrodi: F('#8a8f7c', '#22221f', '#d8d6c6', { body: 0.26, mark: 'stripes' }),
  hyphessobrycon_pulchripinnis: F('#d8cf6a', '#efe6a0', '#ece4b4', { body: 0.32 }),
  hyphessobrycon_megalopterus: F('#5f5a5a', '#1f1e20', '#a39c98', { body: 0.36, mark: 'spots' }),
  hyphessobrycon_anisitsi: F('#b5b7a6', '#c8503a', '#dedccc', { body: 0.32 }),
  nematobrycon: F('#8f7f9c', '#2b2a36', '#d6c8a0', { body: 0.28, mark: 'stripes' }),
  phenacogrammus: F('#6f8fa3', '#d8a94e', '#c9b7a8', { body: 0.34, mark: 'stripes' }),
  devario: F('#6f93a5', '#e0c46a', '#d5dcd6', { body: 0.27, mark: 'stripes' }),
  pethia: F('#c46f3c', '#8a4a2a', '#e6b98a', { body: 0.38 }),
  puntius: F('#b8452f', '#7f2f24', '#d98a6a', { body: 0.28, mark: 'stripes' }),
  puntigrus: F('#dba956', '#26231f', '#eddcae', { body: 0.42, mark: 'bars' }),
  corydoras_panda: F('#ddc9a8', '#2c2826', '#efe3cc', { body: 0.3, mark: 'bars' }),
  corydoras_sterbai: F('#3a3630', '#d9cfae', '#d8c9a0', { body: 0.3, mark: 'spots' }),
  otocinclus: F('#8d8566', '#3d3a2c', '#e6dfc4', { body: 0.2, mark: 'stripes' }),
  ancistrus: F('#4d4334', '#8a7a58', '#8d7f66', { body: 0.22, mark: 'spots' }),
  hypostomus: F('#6e5a3e', '#3a2f22', '#a08c68', { body: 0.22, mark: 'spots' }),
  panaque: F('#5a5648', '#2a2824', '#8a8470', { body: 0.27, mark: 'stripes' }),
  kryptopterus: F('#c9d6d0', '#8fa39c', '#dfe8e2', { body: 0.2 }),
  gnathonemus: F('#2f2b2b', '#e2dcc8', '#3a3535', { body: 0.2 }),
  pantodon: F('#8a7350', '#4c3c28', '#cdb78c', { body: 0.22, mark: 'spots' }),
  aphyosemion: F('#b06a3c', '#c8402f', '#d9a25c', { body: 0.2, mark: 'spots' }),
  toxotes: F('#d6d4c0', '#2a2925', '#ecead9', { body: 0.42, mark: 'bars' }),
  astronotus: F('#3a332d', '#d0692e', '#5c4c3c', { body: 0.46, mark: 'spots' }),
  cyphotilapia: F('#a9bfd2', '#2a3442', '#d5dfe6', { body: 0.44, mark: 'bars' }),
  amatitlania: F('#9aa0a0', '#2f3234', '#c9c4b4', { body: 0.42, mark: 'bars' }),
  amphilophus: F('#e28a3a', '#d06a28', '#f0c48a', { body: 0.46 }),
  rocio: F('#3b4258', '#6fa3b4', '#5a5a62', { body: 0.44, mark: 'spots' }),
  labidochromis: F('#ecc83a', '#d9ab28', '#f3dc78', { body: 0.3 }),
  metriaclima: F('#7fb0d4', '#2f4f7c', '#b9d2e2', { body: 0.32, mark: 'bars' }),
  apistogramma: F('#a59468', '#2f2a22', '#e2cf86', { body: 0.3, mark: 'stripes' }),
  mikrogeophagus: F('#d8b85a', '#3f6fb0', '#e6a27a', { body: 0.4, mark: 'spots' }),
  symphysodon: F('#c8703a', '#3a6f9a', '#dba06a', { body: 0.78, mark: 'bars' }),
  trichogaster: F('#8fb0c4', '#4a6a86', '#c8d6da', { body: 0.38, mark: 'spots' }),
  trichopodus: F('#a99a80', '#efe6d2', '#d8844a', { body: 0.36, mark: 'spots' }),
  poecilia_latipinna: F('#8a9a74', '#5f7258', '#d0d4b8', { body: 0.32, mark: 'spots' }),
  poecilia_sphenops: F('#26262a', '#1c1c20', '#34343a', { body: 0.3 }),
  xiphophorus: F('#d0552c', '#a83c22', '#e6a070', { body: 0.27, mark: 'stripes' }),
  cyprinus: F('#f1eadc', '#d8532a', '#f6f1e6', { body: 0.28, mark: 'spots' }),
  // Amphibiens
  agalychnis: ['frog', '#5fae3f', '#3f6fb0', '#f0ead6'],
  hyla: ['frog', '#74b244', '#5f9a3c', '#efe9d2'],
  rhacophorus: ['frog', '#4f9f45', '#3f863a', '#ecead0'],
  oophaga: ['frog', '#cc3b26', '#2f4f9a', '#cc3b26'],
  dendrobates_leucomelas: ['frog', '#e6bf2e', '#1c1b1a', '#26231f'],
  dendrobates_auratus: ['frog', '#3a9f7c', '#1b1d1c', '#2a4a40'],
  ameerega: ['frog', '#24201d', '#6fae3c', '#3f4a5a'],
  dyscophus: ['frog', '#cc4a28', '#c04424', '#ecd9b0', { body: 1.2 }],
  ceratophrys_ornata: ['frog', '#6f9a3c', '#5a3626', '#e2cf90', { body: 1.35 }],
  ceratophrys_cranwelli: ['frog', '#8a7248', '#4f3e28', '#e0d0a0', { body: 1.35 }],
  bombina: ['frog', '#5fa040', '#1f2a1c', '#d8502c'],
  rhinella: ['frog', '#8a6d4a', '#6a5238', '#d9c8a4', { body: 1.2 }],
  anaxyrus: ['frog', '#92815f', '#5a4d38', '#e2d8bc', { body: 1.15 }],
  xenopus: ['frog', '#7a7a58', '#54553c', '#dcd6b8'],
  pelophylax: ['frog', '#6f9340', '#3c4a28', '#e6e2c6'],
  salamandra: ['newt', '#1d1b1a', '#e8bf2c', '#26221f', { mark: 'spots' }],
  ichthyosaura: ['newt', '#3f5a7a', '#28374a', '#dd7a2c'],
  triturus: ['newt', '#4f8f45', '#25301f', '#8f8a78', { mark: 'spots' }],
  // Reptiles
  tiliqua: ['lizard', '#b39468', '#5c4630', '#e2d2ae', { mark: 'bars', tail: 0.36, body: 0.09, leg: 0.06 }],
  iguana: ['lizard', '#6f9a4c', '#4f6f3a', '#b4c48a', { mark: 'bars', tail: 0.66, body: 0.05, crest: '#8a9a5c' }],
  agama: ['lizard', '#3f4f8a', '#d8703a', '#8a90a8', { tail: 0.56, body: 0.06, head: '#d8703a' }],
  anolis_carolinensis: ['lizard', '#6fb344', '#5a9a38', '#dfe6c4', { tail: 0.62, body: 0.045 }],
  anolis_equestris: ['lizard', '#5fa53c', '#d8d06a', '#c6d8a0', { tail: 0.6, body: 0.05 }],
  basiliscus: ['lizard', '#4fa04c', '#63b8a8', '#b8dca0', { tail: 0.68, body: 0.045, crest: '#5fb06a' }],
  calumma: ['lizard', '#4f9a8c', '#d8c04a', '#a0c8a8', { tail: 0.42, body: 0.085, crest: 'casque', mark: 'bars' }],
  furcifer: ['lizard', '#3f9a7a', '#c8482f', '#b4d0a4', { tail: 0.44, body: 0.08, crest: 'casque', mark: 'bars' }],
  chlamydosaurus: ['lizard', '#a5825a', '#6d5238', '#e0cfa8', { tail: 0.64, body: 0.05, mark: 'bars' }],
  eumeces: ['lizard', '#a8a48c', '#d8843c', '#ece4c8', { tail: 0.52, body: 0.055, mark: 'spots', leg: 0.08 }],
  phelsuma: ['lizard', '#3f9d44', '#c9402c', '#dfe8c4', { tail: 0.5, body: 0.05, mark: 'spots' }],
  rhacodactylus: ['lizard', '#8d8566', '#c9c0a0', '#ddd6ba', { tail: 0.32, body: 0.08, mark: 'spots' }],
  uroplatus: ['lizard', '#8a5a38', '#5f3d26', '#b88c60', { tail: 0.36, body: 0.06, mark: 'spots' }],
  salvator_merianae: ['lizard', '#26241f', '#e6e0cc', '#e0d8bc', { tail: 0.58, body: 0.055, mark: 'bars' }],
  salvator_rufescens: ['lizard', '#a8452c', '#4f2a20', '#dcb898', { tail: 0.58, body: 0.055, mark: 'bars' }],
  timon: ['lizard', '#5f9040', '#3f86c0', '#d8dca0', { tail: 0.62, body: 0.045, mark: 'spots' }],
  varanus_exanthematicus: ['lizard', '#a08c6a', '#6a5a42', '#dfd0ac', { tail: 0.5, body: 0.065, mark: 'spots' }],
  varanus_gilleni: ['lizard', '#a5764c', '#6a4a32', '#dcc8a0', { tail: 0.54, body: 0.045, mark: 'bars' }],
  varanus_niloticus: ['lizard', '#4f5038', '#d6c468', '#d8cc90', { tail: 0.58, body: 0.05, mark: 'bars' }],
  varanus_salvator: ['lizard', '#3f3a30', '#c9b86a', '#ddd2a0', { tail: 0.6, body: 0.05, mark: 'spots' }],
  boa: ['snake', '#c2a27a', '#6a3f2a', '#e6d8bc', { body: 0.021 }],
  corallus: ['snake', '#4f9f45', '#efeedd', '#e2d878', { body: 0.019 }],
  epicrates: ['snake', '#a5532c', '#2c1f1a', '#e6d2ae', { body: 0.017 }],
  eryx: ['snake', '#7a5236', '#6a462e', '#a88460', { body: 0.024 }],
  lampropeltis_californiae: ['snake', '#2a2422', '#efe8d6', '#e8e0cc', { body: 0.013 }],
  lampropeltis_triangulum: ['snake', '#c23a28', '#24201e', '#ecdcae', { body: 0.012 }],
  lampropeltis_getula: ['snake', '#221f1e', '#e2dcc4', '#d8d0b4', { body: 0.013 }],
  malayopython: ['snake', '#b08c50', '#2f2822', '#e8dcb4', { body: 0.0155 }],
  morelia: ['snake', '#4a4434', '#d6c67c', '#e6dcb0', { body: 0.016 }],
  opheodrys: ['snake', '#7ab844', '#6aa83a', '#e8e69c', { body: 0.0095 }],
  pantherophis_emoryi: ['snake', '#b4ab98', '#6a5a48', '#e8e2d0', { body: 0.0125 }],
  pantherophis_obsoletus: ['snake', '#2c2926', '#3f3a34', '#d8d2c0', { body: 0.0125 }],
  python_bivittatus: ['snake', '#b49a66', '#5a4028', '#e8dcb8', { body: 0.02 }],
  python_sebae: ['snake', '#a08458', '#4f3a26', '#e0d2ac', { body: 0.019 }],
  trachemys: ['turtle', '#4c5a34', '#c23c2c', '#d8c05a'],
  graptemys: ['turtle', '#6a6a44', '#e2d070', '#e0d49a'],
  chelodina: ['turtle', '#4a3a2c', '#6d5a44', '#cdbb90', { neck: 0.62 }],
  testudo_hermanni: ['tortoise', '#d0ac54', '#2f281f', '#a08a5a'],
  testudo_graeca: ['tortoise', '#c2a466', '#4f4230', '#a08c60'],
  testudo_marginata: ['tortoise', '#3a3128', '#cfa85a', '#8f7a52'],
  stigmochelys: ['tortoise', '#dcc690', '#332a20', '#c8b080'],
  astrochelys: ['tortoise', '#2c2620', '#e2bc4c', '#c2a45a'],
  geochelone: ['tortoise', '#2f281f', '#e6cc74', '#c8ac68'],
  // Invertébrés
  avicularia: ['spider', '#2d2a30', '#c0705a', '#4a4048'],
  brachypelma_smithi: ['spider', '#241d1a', '#d87a34', '#4c3a30'],
  brachypelma_albopilosum: ['spider', '#4a3a2c', '#8a6a48', '#6d5640'],
  brachypelma_auratum: ['spider', '#231e1c', '#cf6a3c', '#443630'],
  cyriopagopus: ['spider', '#2f3f7a', '#4f63a8', '#8a7f6a'],
  grammostola: ['spider', '#5c4a40', '#a5786a', '#7d6458'],
  lasiodora: ['spider', '#2c2422', '#a56a5a', '#463834'],
  theraphosa: ['spider', '#4a3226', '#6d4c38', '#7a5a44'],
  pandinus: ['scorpion', '#1f2224', '#2c3134', '#33393c'],
  euscorpius: ['scorpion', '#3f2c20', '#c08a4a', '#5a4230'],
  gromphadorhina: ['roach', '#5a3220', '#2c1c16', '#8a5434'],
  porcellio: ['roach', '#7f7c76', '#5f5c57', '#a8a49c'],
  achatina: ['snail', '#a57446', '#5f3f28', '#8f7a62'],
  helix: ['snail', '#c8a878', '#a07c50', '#b0a088'],
  archispirostreptus: ['millipede', '#2a2220', '#4a3428', '#6a3f30'],
  coenobita: ['crab', '#a54a32', '#c8b492', '#7f3a2c'],
  caridina: ['shrimp', '#b9b49a', '#7a5a42', '#d8d4c0'],
  hymenopus: ['mantis', '#f0c8d4', '#f7ecee', '#e6a8ba'],
  phyllium: ['leaf', '#7fae3f', '#a8c85a', '#5f8a30'],
};

/** Allure d'une espèce : la sienne, sinon celle de son genre. */
export const lookOf = (id: string): Look | undefined => {
  const parts = id.split('_');
  return LOOKS[parts.slice(0, 2).join('_')] ?? LOOKS[parts[0]];
};

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Teinte d'un point du corps : `t` de la tête à la queue, `up` du ventre (−1) au dos (1). */
export function coat([, base, second, belly = base, { mark, head } = {}]: Look, headEnd = 0.16): (t: number, up: number) => Rgb {
  const [a, b, c] = [rgb(base), rgb(second), rgb(belly)];
  const face = head ? rgb(head) : null;
  return (t, up) => {
    const back = face && t < headEnd ? face : mark === 'bars' ? (Math.sin(t * 34) > 0.35 ? b : a) : mark === 'stripes' ? (Math.abs(up - 0.25) < 0.22 ? b : a) : mark === 'spots' ? (noise(t * 13, up * 2.6 + 3, 5) > 0.58 ? b : a) : mix(a, b, clamp01(up) * 0.25);
    return mix(c, back, clamp01((up + 0.55) * 2.4));
  };
}

const at = (length: number, x: number, y: number, z: number) => new Vector3(length * x, length * y, length * z);
const eyes = (m: Mesher, length: number, x: number, y: number, z: number, r: number) => {
  for (const side of [-1, 1]) m.ellipsoid(at(length, x, y, side * z), [length * r, length * r, length * r * 0.7], () => [0.03, 0.025, 0.02], { rings: 6, sides: 8 });
};
/** Membre effilé passant par ces points. */
const limb = (m: Mesher, length: number, points: [number, number, number][], thick: number, thin: number, color: Rgb, sides = 7) =>
  m.tube(points.map((p) => at(length, ...p)), (t) => [length * (thick + (thin - thick) * t), length * (thick + (thin - thick) * t)], () => color, { sides });

function rodent(length: number, look: Look) {
  const [, base, second, belly = base, o = {}] = look;
  const m = new Mesher();
  const [a, b, c] = [rgb(base), rgb(second), rgb(belly)];
  const body = o.body ?? 0.28;
  const fur = (up: number, f: number): Rgb => {
    const patch = o.mark === 'spots' ? noise(f * 2.2 + 4, up * 1.6, 2) > 0.55 : o.mark === 'stripes' ? up > 0.72 : false;
    return mix(c, patch ? b : mix(a, b, noise(f * 6, up * 6, 1) * 0.25), clamp01(up * 1.5 + 0.62));
  };
  m.ellipsoid(at(length, -0.1, body * 1.02, 0), [length * 0.4, length * body, length * body * 0.92], fur, { rings: 14, sides: 20, rough: o.wool ? 0.35 : 0 });
  m.ellipsoid(at(length, 0.29, body * 1.05, 0), [length * 0.22, length * body * 0.68, length * body * 0.7], o.wool ? () => c : fur, { rings: 12, sides: 16 });
  if (o.wool) {
    // Piquants du hérisson, couchés vers l'arrière.
    for (let i = 0; i < 260; i += 1) {
      const u = (i * 0.618) % 1;
      const phi = Math.acos(1 - ((i + 0.5) / 260) * 1.05);
      const n = new Vector3(Math.sin(phi) * Math.cos(u * Math.PI * 2), Math.cos(phi), Math.sin(phi) * Math.sin(u * Math.PI * 2));
      const p = at(length, -0.1 + n.x * 0.39, body * 1.02 + n.y * body * 0.96, n.z * body * 0.9);
      m.tube([p, p.clone().addScaledVector(n.add(new Vector3(-0.55, 0.1, 0)).normalize(), length * 0.09)], (t) => [length * 0.007 * (1 - t * 0.8), length * 0.007 * (1 - t * 0.8)], (t) => mix(a, c, t), { sides: 4 });
    }
  }
  m.ellipsoid(at(length, 0.5, body * 0.95, 0), [length * 0.022, length * 0.018, length * 0.022], () => rgb('#c77d74'), { rings: 6, sides: 8 });
  eyes(m, length, 0.4, body * 1.32, body * 0.46, 0.025);
  const ear = o.ear ?? 0.06;
  for (const side of [-1, 1]) {
    m.ellipsoid(at(length, 0.2, body * 1.62 + ear * 0.4, side * body * 0.5), [length * 0.022, length * ear, length * ear * 0.82], () => mix(a, rgb('#c98f80'), 0.45), { rings: 8, sides: 10 });
    for (const x of [0.22, -0.24]) m.ellipsoid(at(length, x, 0.032, side * body * 0.55), [length * 0.075, length * 0.032, length * 0.04], () => rgb('#e2c3ae'), { rings: 6, sides: 8 });
  }
  if (o.tail) {
    // Queue touffue : phalanger, tamia, chinchilla.
    const fluffy = (o.ear ?? 0) > 0.12 || o.mark === 'stripes';
    const width = fluffy ? 0.055 : 0.016;
    limb(m, length, [[-0.46, body * 0.8, 0], [-0.46 - o.tail * 0.35, fluffy ? body : 0.05, 0.05], [-0.46 - o.tail * 0.7, fluffy ? body * 1.1 : 0.02, 0.12], [-0.46 - o.tail, fluffy ? body * 1.3 : 0.015, 0.1]], width, fluffy ? width * 0.9 : 0.005, fluffy ? mix(a, b, 0.4) : rgb('#c9a08e'), 9);
  }
  return m.build();
}

function rabbit(length: number, [, base, second, belly = base]: Look) {
  const m = new Mesher();
  const [a, b, c] = [rgb(base), rgb(second), rgb(belly)];
  const fur = (up: number, f: number): Rgb => mix(c, mix(a, b, noise(f * 6, up * 6, 1) * 0.5), clamp01(up * 1.5 + 0.7));
  m.ellipsoid(at(length, -0.16, 0.27, 0), [length * 0.34, length * 0.27, length * 0.23], fur, { rings: 14, sides: 20 });
  m.ellipsoid(at(length, 0.1, 0.23, 0), [length * 0.22, length * 0.2, length * 0.17], fur, { rings: 12, sides: 16 });
  m.ellipsoid(at(length, 0.33, 0.4, 0), [length * 0.16, length * 0.125, length * 0.11], fur, { rings: 12, sides: 16 });
  m.ellipsoid(at(length, -0.5, 0.26, 0), [length * 0.06, length * 0.06, length * 0.06], () => rgb('#f4efe4'), { rings: 8, sides: 10 });
  m.ellipsoid(at(length, 0.485, 0.405, 0), [length * 0.014, length * 0.014, length * 0.02], () => rgb('#c78a80'), { rings: 5, sides: 8 });
  eyes(m, length, 0.385, 0.44, 0.095, 0.02);
  for (const side of [-1, 1]) {
    m.tube([at(length, 0.27, 0.48, side * 0.045), at(length, 0.21, 0.62, side * 0.07), at(length, 0.15, 0.76, side * 0.085)], (t) => [length * 0.02, length * 0.045 * Math.sin(Math.PI * (0.22 + t * 0.7))], (_t, angle) => (Math.sin(angle) < -0.2 ? rgb('#d3a596') : a), { sides: 10 });
    m.ellipsoid(at(length, -0.2, 0.15, side * 0.17), [length * 0.19, length * 0.16, length * 0.08], fur, { rings: 10, sides: 12 });
    m.ellipsoid(at(length, -0.05, 0.03, side * 0.16), [length * 0.17, length * 0.032, length * 0.045], () => c, { rings: 6, sides: 10 });
    limb(m, length, [[0.17, 0.2, side * 0.09], [0.2, 0.1, side * 0.1], [0.24, 0.02, side * 0.1]], 0.045, 0.032, mix(a, c, 0.4), 9);
  }
  return m.build();
}

/** Quadrupède : ferme, furet, capybara, mara, daim. */
function beast(length: number, look: Look) {
  const [, base, second, , o = {}] = look;
  const m = new Mesher();
  const [a, b] = [rgb(base), rgb(second)];
  const paint = coat(look, 0);
  const leg = o.leg ?? 0.4;
  const r = o.body ?? 0.16;
  const neck = o.neck ?? 0.25;
  const spine = leg + r * 0.9;
  const rough = o.wool ? 0.16 : 0;
  // Du poitrail (t = 0) à la croupe.
  m.tube(Array.from({ length: 18 }, (_, i) => at(length, 0.36 - (i / 17) * 0.8, spine + Math.sin((i / 17) * Math.PI) * 0.012, 0)), (t) => {
    const round = Math.pow(Math.sin(Math.PI * (0.13 + t * 0.76)), 0.42);
    return [length * r * round * (1.02 + (t > 0.3 && t < 0.8 ? 0.06 : 0)), length * r * 0.8 * round];
  }, (t, angle) => paint(0.2 + t * 0.8, Math.sin(angle)), { sides: 20, roughness: rough });
  const face = o.head ? rgb(o.head) : a;
  const sheep = Boolean(o.wool) && neck < 0.4;
  // Toison d'un mouton : des boucles serrées sur tout le corps, jusqu'à la nuque.
  if (sheep) for (let i = 0; i < 92; i += 1) {
    const t = ((i * 0.618) % 1) * 0.94;
    const angle = i * 2.4;
    const round = Math.pow(Math.sin(Math.PI * (0.13 + t * 0.76)), 0.42);
    m.ellipsoid(at(length, 0.37 - t * 0.84, spine + Math.sin(angle) * r * round * 0.94, Math.cos(angle) * r * 0.76 * round), [length * 0.052, length * 0.046, length * 0.05], () => mix(a, b, 0.08 + ((i * 7) % 10) / 34), { rings: 5, sides: 7 });
  }
  const hx = 0.36 + neck * 0.5;
  const hy = spine + neck * 0.86 + r * 0.25;
  m.tube([at(length, 0.24, spine + r * 0.2, 0), at(length, 0.33, spine + r * 0.5 + neck * 0.3, 0), at(length, hx - 0.03, hy - neck * 0.12, 0), at(length, hx, hy, 0)], (t) => [length * r * (0.78 - t * (neck > 0.5 ? 0.42 : 0.36)), length * r * (0.6 - t * (neck > 0.5 ? 0.3 : 0.22))], (t, angle) => paint(0.2 + t * 0.05, Math.sin(angle) + 0.4), { sides: 14, roughness: rough });
  // Tête : crâne puis museau.
  const skull = Math.max(r * 0.5, 0.045);
  const muzzle = leg < 0.3 ? skull * 1.5 : skull * 2.3;
  m.tube([at(length, hx - skull * 0.7, hy + skull * 0.2, 0), at(length, hx + skull * 0.3, hy + skull * 0.15, 0), at(length, hx + muzzle * 0.7, hy - skull * 0.35, 0), at(length, hx + muzzle, hy - skull * 0.6, 0)], (t) => {
    const w = t < 0.35 ? 0.75 + t : 1.1 - (t - 0.35) * 0.72;
    return [length * skull * w, length * skull * w * 0.78];
  }, (t) => (t > 0.86 ? mix(face, [0.12, 0.09, 0.08], 0.6) : face), { sides: 14 });
  eyes(m, length, hx + skull * 0.55, hy + skull * 0.5, skull * 0.72, Math.max(0.007, skull * 0.13));
  const ear = o.ear ?? 0.06;
  const droop = o.horns || (o.wool && neck < 0.4) || leg < 0.3;
  for (const side of [-1, 1]) {
    const root: [number, number, number] = [hx - skull * 0.35, hy + skull * 0.85, side * skull * 0.55];
    limb(m, length, [root, [root[0] - ear * 0.12, root[1] + ear * (droop ? 0.18 : 0.6), root[2] + side * ear * (droop ? 0.6 : 0.16)], [root[0] - ear * 0.05, root[1] + ear * (droop ? 0.05 : 1), root[2] + side * ear * (droop ? 1 : 0.2)]], ear * 0.24, ear * 0.05, mix(face, b, 0.25), 7);
    if (o.horns) limb(m, length, [[root[0] + 0.01, root[1], side * skull * 0.3], [root[0] - 0.02, root[1] + 0.06, side * (skull * 0.3 + 0.03)], [root[0] - 0.07, root[1] + 0.12, side * (skull * 0.3 + 0.04)]], 0.013, 0.004, rgb('#8f8068'), 7);
    for (const [x, back] of [[0.27, 0], [-0.36, 1]] as const) {
      const hoof = leg > 0.3;
      limb(m, length, [[x, spine - r * 0.15, side * r * 0.45], [x + (back ? -0.03 : 0.012), leg * 0.55, side * r * 0.5], [x + (back ? -0.012 : 0), leg * 0.18, side * r * 0.5], [x + 0.012, 0.012, side * r * 0.5]], Math.max(r * (hoof ? 0.33 : 0.42), 0.03), Math.max(r * 0.15, 0.018), sheep ? face : mix(a, b, 0.12), 10);
      // Épaule et cuisse : la patte naît du corps au lieu d'y être plantée.
      if (hoof && !sheep) m.ellipsoid(at(length, x + (back ? 0.005 : -0.01), spine - r * 0.12, side * r * 0.42), [length * r * (back ? 0.62 : 0.5), length * r * 0.85, length * r * 0.42], () => paint(back ? 0.86 : 0.3, 0.45), { rings: 9, sides: 12 });
      m.ellipsoid(at(length, x + 0.022, 0.014, side * r * 0.5), [length * (hoof ? 0.032 : 0.04), length * 0.02, length * 0.026], () => (hoof ? rgb('#3a322b') : mix(a, b, 0.5)), { rings: 6, sides: 9 });
    }
  }
  if (o.mane) for (let i = 0; i < 12; i += 1) {
    const t = i / 11;
    m.blade({ base: at(length, 0.27 + (hx - 0.29) * t, spine + r * 0.85 + (hy + skull * 0.75 - spine - r * 0.85) * t, 0), direction: new Vector3(-0.5, 0.35, 0.7).normalize(), length: length * 0.11, width: length * 0.05, droop: 0.9, low: b, high: b, segments: 4 });
  }
  if (o.tail) {
    const bushy = o.mane || leg < 0.15;
    limb(m, length, [[-0.44, spine + r * 0.35, 0], [-0.5 - o.tail * 0.2, spine + r * 0.05, 0], [-0.5 - o.tail * (leg < 0.15 ? 0.95 : 0.25), Math.max(0.05, spine - o.tail * 0.8), 0]], bushy ? 0.028 : 0.016, bushy ? 0.034 : 0.012, mix(a, b, 0.7), 8);
  }
  return m.build();
}

function wallaby(length: number, [, base, second, belly = base]: Look) {
  const m = new Mesher();
  const [a, b, c] = [rgb(base), rgb(second), rgb(belly)];
  const fur = (up: number, f: number): Rgb => mix(a, f > 0.25 ? c : b, f > 0.25 ? clamp01(f) * 0.8 : clamp01(up) * 0.4);
  m.tube([at(length, -0.16, 0.24, 0), at(length, -0.08, 0.42, 0), at(length, 0.05, 0.66, 0), at(length, 0.12, 0.86, 0), at(length, 0.15, 0.98, 0)], (t) => [length * (0.2 - t * 0.14), length * (0.17 - t * 0.115)], (t, angle) => fur(t, -Math.sin(angle)), { sides: 16 });
  m.tube([at(length, 0.08, 1.02, 0), at(length, 0.18, 1.02, 0), at(length, 0.32, 0.95, 0)], (t) => [length * (0.075 - t * 0.045), length * (0.062 - t * 0.036)], () => a, { sides: 12 });
  eyes(m, length, 0.2, 1.04, 0.05, 0.014);
  limb(m, length, [[-0.2, 0.22, 0], [-0.45, 0.07, 0], [-0.75, 0.035, 0.03], [-1.05, 0.03, 0.08]], 0.075, 0.02, a, 10);
  for (const side of [-1, 1]) {
    limb(m, length, [[0.09, 1.05, side * 0.035], [0.06, 1.13, side * 0.06], [0.06, 1.22, side * 0.07]], 0.028, 0.008, mix(a, b, 0.4), 8);
    m.ellipsoid(at(length, -0.08, 0.27, side * 0.13), [length * 0.17, length * 0.15, length * 0.075], fur, { rings: 10, sides: 12 });
    limb(m, length, [[-0.14, 0.18, side * 0.15], [-0.16, 0.05, side * 0.15], [0.16, 0.025, side * 0.15]], 0.038, 0.02, mix(a, b, 0.25), 8);
    limb(m, length, [[0.1, 0.7, side * 0.1], [0.18, 0.58, side * 0.1], [0.25, 0.54, side * 0.07]], 0.03, 0.014, b, 7);
  }
  return m.build();
}

/** Oiseau debout. `length` : du bec au bout du corps ; la queue, quand elle est longue, s'y ajoute. */
function bird(length: number, look: Look) {
  const [, base, wing, belly = base, o = {}] = look;
  const m = new Mesher();
  const [a, w, c] = [rgb(base), rgb(wing), rgb(belly)];
  const face = o.head ? rgb(o.head) : a;
  const leg = o.leg ?? 0.07;
  const neck = o.neck ?? 0.06;
  const tail = o.tail ?? 0.3;
  const upright = o.beak === 'hook' || (o.beak === 'seed' && leg < 0.1);
  const tall = neck > 0.3;
  // La queue compte dans la longueur publiée des perruches et des aras : le corps se réduit d'autant.
  const L = length / (0.78 + tail * (upright ? 0.72 : 0.6));
  const lean = upright ? 0.95 : tall ? 0.18 : 0.36;
  const along = new Vector3(Math.cos(lean), Math.sin(lean), 0);
  const center = new Vector3(0, L * (leg + 0.2), 0);
  const point = (d: number, h = 0) => center.clone().addScaledVector(along, L * d).add(new Vector3(-Math.sin(lean) * L * h, Math.cos(lean) * L * h, 0));
  const shade = (t: number, up: number): Rgb => {
    const back = o.mark === 'bars' ? (Math.sin(t * 60) > 0.2 ? mix(a, [0.08, 0.08, 0.07], 0.6) : w) : o.mark === 'spots' && noise(t * 16, up * 5, 3) > 0.6 ? mix(a, [1, 1, 1], 0.45) : a;
    return mix(c, back, clamp01((up + 0.25) * 2));
  };
  m.tube(Array.from({ length: 16 }, (_, i) => point(0.3 - (i / 15) * 0.62)), (t) => {
    const r = 0.17 * Math.pow(Math.sin(Math.PI * (0.16 + t * 0.78)), 0.62);
    return [L * r, L * r * 0.92];
  }, (t, angle) => shade(t, Math.sin(angle)), { sides: 18 });
  const chest = point(0.26, 0.03);
  const head = chest.clone().add(new Vector3(L * (tall ? neck * 0.42 : upright ? 0.03 : 0.1), L * (neck + (upright ? 0.12 : 0.11)), 0));
  const bend = chest.clone().lerp(head, 0.5).add(new Vector3(tall ? L * neck * 0.12 : 0, 0, 0));
  m.tube([point(0.14), chest, bend, head], (t) => [L * (0.14 - t * (tall ? 0.105 : 0.045)), L * (0.13 - t * (tall ? 0.095 : 0.04))], (t) => (t > (tall ? 0.35 : 0.62) ? face : mix(c, a, 0.5)), { sides: 14 });
  const hr = tall ? 0.062 : 0.11;
  m.ellipsoid(head, [L * hr * 1.08, L * hr, L * hr * 0.92], (up) => mix(face, a, o.head ? 0 : clamp01(up) * 0.3), { rings: 12, sides: 16 });
  for (const side of [-1, 1]) m.ellipsoid(head.clone().add(new Vector3(L * hr * 0.5, L * hr * 0.28, side * L * hr * 0.8)), [L * hr * 0.15, L * hr * 0.15, L * hr * 0.1], () => [0.03, 0.025, 0.02], { rings: 6, sides: 8 });
  const beak = rgb(o.bill ?? '#4a4540');
  const tip = head.clone().add(new Vector3(L * hr * 0.85, -L * hr * 0.12, 0));
  const reach = (o.beak === 'giant' ? 0.42 : o.beak === 'duck' ? 0.13 : o.beak === 'hook' ? 0.08 : 0.07) * (tall && o.beak !== 'duck' ? 1.1 : 1);
  const depth = o.beak === 'giant' ? 0.075 : o.beak === 'hook' ? 0.055 : o.beak === 'seed' ? 0.045 : 0.024;
  const drop = o.beak === 'hook' ? 0.085 : o.beak === 'giant' ? 0.08 : 0.012;
  m.tube([tip.clone().add(new Vector3(-L * 0.02, 0, 0)), tip.clone().add(new Vector3(L * reach * 0.6, -L * drop * 0.25, 0)), tip.clone().add(new Vector3(L * reach, -L * drop, 0))], (t) => [L * depth * (1 - t * 0.82), L * (o.beak === 'duck' ? 0.036 : depth * 0.62) * (1 - t * (o.beak === 'duck' ? 0.25 : 0.8))], () => beak, { sides: 10 });
  if (o.crest) for (let i = 0; i < 6; i += 1) m.blade({ base: head.clone().add(new Vector3(L * hr * (0.45 - i * 0.2), L * hr * 0.8, 0)), direction: new Vector3(-0.35 - i * 0.12, 1, (i % 2 ? 1 : -1) * 0.08).normalize(), length: L * (leg > 0.2 ? 0.055 : 0.13), width: L * 0.032, droop: 0.25, low: rgb(o.crest), high: rgb(o.crest), segments: 4, swayTo: 0 });
  // Ailes repliées, posées sur les flancs, et queue en éventail serré.
  for (const side of [-1, 1]) m.tube([point(0.2, 0.05), point(0.02, 0.05), point(-0.2, 0.02), point(-0.4, 0)].map((p, i) => p.add(new Vector3(0, 0, side * L * [0.1, 0.145, 0.11, 0.03][i]))), (t) => [L * 0.12 * Math.sin(Math.PI * (0.2 + t * 0.74)), L * 0.034 * Math.sin(Math.PI * (0.2 + t * 0.74))], (t, angle) => (o.mark === 'bars' && Math.sin(t * 40) > 0.3 ? mix(w, [0.08, 0.08, 0.07], 0.65) : mix(w, a, clamp01(Math.sin(angle)) * 0.25)), { sides: 12 });
  const down = upright ? 0.25 : 0;
  m.tube([point(-0.24), point(-0.3 - tail * 0.45, -down * tail * 0.1), point(-0.3 - tail, -down * tail * 0.25)], (t) => [L * 0.022 * (1 - t * 0.6), L * (0.075 - t * (tail > 0.55 ? 0.055 : 0.02))], (t) => mix(a, w, 0.4 + t * 0.5), { sides: 10 });
  const foot = rgb(o.beak === 'duck' ? '#d8863a' : '#8f7a6a');
  for (const side of [-1, 1]) {
    const z = side * L * 0.07;
    const hip = new Vector3(L * (upright ? -0.02 : 0.01), L * (leg + 0.1), z);
    if (leg > 0.2) m.tube([hip.clone().add(new Vector3(0, L * 0.06, 0)), hip.clone().add(new Vector3(0, -L * leg * 0.32, 0))], (t) => [L * (0.075 - t * 0.045), L * (0.06 - t * 0.034)], () => mix(c, a, 0.5), { sides: 9 });
    m.tube([hip, new Vector3(L * 0.0, L * leg * 0.45, z), new Vector3(L * 0.012, L * 0.01, z)], () => [L * 0.013, L * 0.013], () => foot, { sides: 7 });
    for (const spread of [-0.5, 0, 0.5]) m.tube([new Vector3(L * 0.012, L * 0.01, z), new Vector3(L * (0.012 + 0.06 * Math.cos(spread)), L * 0.006, z + L * 0.06 * Math.sin(spread))], () => [L * 0.008, L * 0.008], () => foot, { sides: 5 });
  }
  return m.build();
}

function tortoise(length: number, [, base, second, belly = base]: Look) {
  const m = new Mesher();
  const [a, b, c] = [rgb(base), rgb(second), rgb(belly)];
  m.ellipsoid(at(length, 0, 0.22, 0), [length * 0.46, length * 0.32, length * 0.34], (up, f) => (Math.abs(Math.sin(f * 7.5)) < 0.3 || Math.abs(up - 0.45) < 0.07 ? b : mix(a, b, noise(f * 8, up * 6, 2) * 0.45)), { rings: 18, sides: 28 });
  m.ellipsoid(at(length, 0, 0.14, 0), [length * 0.43, length * 0.08, length * 0.31], () => mix(c, b, 0.2));
  m.tube([at(length, 0.38, 0.17, 0), at(length, 0.5, 0.21, 0), at(length, 0.6, 0.24, 0)], (t) => [length * (0.05 + t * 0.014), length * (0.05 + t * 0.012)], () => c, { sides: 12 });
  eyes(m, length, 0.6, 0.26, 0.052, 0.012);
  for (const x of [0.27, -0.29]) for (const side of [-1, 1]) limb(m, length, [[x, 0.16, side * 0.22], [x + 0.05 * Math.sign(x), 0.08, side * 0.31], [x + 0.06 * Math.sign(x), 0.005, side * 0.31]], 0.066, 0.055, mix(c, b, 0.3), 9);
  return m.build();
}

function scorpion(length: number, [, base, second, belly = base]: Look) {
  const m = new Mesher();
  const [a, b, c] = [rgb(base), rgb(second), rgb(belly)];
  m.tube(Array.from({ length: 14 }, (_, i) => at(length, 0.2 - (i / 13) * 0.42, 0.075, 0)), (t) => [length * 0.045 * Math.sin(Math.PI * (0.25 + t * 0.55)), length * 0.09 * Math.sin(Math.PI * (0.28 + t * 0.52))], (t) => (Math.sin(t * 46) > 0.75 ? c : a), { sides: 12 });
  m.tube(Array.from({ length: 18 }, (_, i) => { const u = i / 17; const g = u * Math.PI * 1.08; return at(length, -0.2 - Math.sin(g) * 0.17 + u * 0.06, 0.08 + (1 - Math.cos(g)) * 0.15, 0); }), (t) => { const bead = 0.024 * (0.75 + Math.abs(Math.sin(t * Math.PI * 5)) * 0.35); return [length * (t > 0.93 ? 0.006 : bead), length * (t > 0.93 ? 0.006 : bead)]; }, () => b, { sides: 9 });
  for (const side of [-1, 1]) {
    limb(m, length, [[0.17, 0.07, side * 0.06], [0.28, 0.1, side * 0.17], [0.38, 0.07, side * 0.14]], 0.02, 0.026, a, 8);
    m.ellipsoid(at(length, 0.45, 0.065, side * 0.12), [length * 0.085, length * 0.034, length * 0.045], () => b, { rings: 9, sides: 12 });
    limb(m, length, [[0.49, 0.065, side * 0.14], [0.56, 0.06, side * 0.13], [0.6, 0.055, side * 0.1]], 0.016, 0.004, a, 6);
    for (let k = 0; k < 4; k += 1) limb(m, length, [[0.13 - k * 0.06, 0.07, side * 0.06], [0.16 - k * 0.1, 0.12, side * 0.17], [0.18 - k * 0.14, 0.005, side * 0.27]], 0.013, 0.005, c, 6);
  }
  return m.build();
}

function roach(length: number, [, base, second, belly = base]: Look) {
  const m = new Mesher();
  const [a, b, c] = [rgb(base), rgb(second), rgb(belly)];
  m.tube(Array.from({ length: 22 }, (_, i) => at(length, 0.5 - i / 21, 0.13, 0)), (t) => { const r = Math.pow(Math.sin(Math.PI * (0.08 + t * 0.86)), 0.55); return [length * 0.105 * r, length * 0.21 * r]; }, (t, angle) => (t < 0.24 ? b : Math.sin(t * 62) > 0.55 ? b : mix(c, a, clamp01(Math.sin(angle) + 0.7))), { sides: 16 });
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k += 1) limb(m, length, [[0.22 - k * 0.18, 0.09, side * 0.14], [0.22 - k * 0.24, 0.1, side * 0.28], [0.18 - k * 0.3, 0.005, side * 0.36]], 0.018, 0.007, mix(a, b, 0.4), 6);
    limb(m, length, [[0.48, 0.13, side * 0.05], [0.66, 0.2, side * 0.14], [0.85, 0.16, side * 0.24]], 0.007, 0.003, b, 5);
  }
  return m.build();
}

function snail(length: number, [, base, second, belly = base]: Look) {
  const m = new Mesher();
  const [a, b, c] = [rgb(base), rgb(second), rgb(belly)];
  m.tube(Array.from({ length: 16 }, (_, i) => at(length, 0.5 - i / 15, 0.05 + (i < 3 ? (3 - i) * 0.02 : 0), 0)), (t) => [length * 0.05 * Math.sin(Math.PI * (0.2 + t * 0.76)), length * 0.1 * Math.sin(Math.PI * (0.2 + t * 0.76))], () => c, { sides: 12 });
  // Coquille : un tube enroulé dont le rayon grandit vers l'ouverture.
  const steps = 90;
  m.tube(Array.from({ length: steps + 1 }, (_, i) => { const u = i / steps; const g = u * Math.PI * 5.2; const r = 0.018 + u * u * 0.17; return at(length, -0.1 + Math.cos(g) * r, 0.3 - Math.sin(g) * r, (1 - u) * 0.14 - 0.02); }), (t) => [length * (0.02 + t * t * 0.13), length * (0.02 + t * t * 0.13)], (t, angle) => (Math.sin(t * 90 + angle) > 0.5 ? b : a), { sides: 14 });
  for (const side of [-1, 1]) {
    limb(m, length, [[0.44, 0.1, side * 0.035], [0.52, 0.19, side * 0.055], [0.57, 0.25, side * 0.07]], 0.012, 0.007, c, 6);
    m.ellipsoid(at(length, 0.575, 0.255, side * 0.071), [length * 0.012, length * 0.012, length * 0.012], () => [0.06, 0.05, 0.04], { rings: 5, sides: 7 });
  }
  return m.build();
}

function millipede(length: number, [, base, second]: Look) {
  const m = new Mesher();
  const [a, b] = [rgb(base), rgb(second)];
  const curve = (u: number) => at(length, 0.42 - u * 0.84, 0.045, Math.sin(u * 5.4) * 0.09);
  m.tube(Array.from({ length: 90 }, (_, i) => curve(i / 89)), (t) => { const r = 0.032 * Math.pow(Math.sin(Math.PI * (0.06 + t * 0.88)), 0.3); return [length * r, length * r]; }, (t) => (Math.sin(t * 300) > 0.3 ? b : a), { sides: 12 });
  for (let i = 1; i < 46; i += 1) for (const side of [-1, 1]) { const p = curve(i / 46); m.tube([p.clone().add(at(length, 0, -0.022, side * 0.014)), p.clone().add(at(length, 0.004, -0.043, side * 0.05))], () => [length * 0.0028, length * 0.0028], () => rgb('#a5503a'), { sides: 4 }); }
  return m.build();
}

function crab(length: number, look: Look) {
  const [, base, second] = look;
  const m = new Mesher();
  const a = rgb(base);
  // Bernard-l'ermite terrestre : coquille d'emprunt, pinces et pattes devant.
  const steps = 70;
  m.tube(Array.from({ length: steps + 1 }, (_, i) => { const u = i / steps; const g = u * Math.PI * 4.6; const r = 0.02 + u * u * 0.15; return at(length, -0.16 + Math.cos(g) * r, 0.32 - Math.sin(g) * r, (1 - u) * 0.24 - 0.05); }), (t) => [length * (0.02 + t * t * 0.17), length * (0.02 + t * t * 0.17)], (t) => mix(rgb(second), rgb('#8a7558'), Math.sin(t * 50) * 0.5 + 0.5), { sides: 14 });
  m.ellipsoid(at(length, 0.14, 0.2, 0), [length * 0.13, length * 0.085, length * 0.1], () => a, { rings: 9, sides: 12 });
  for (const side of [-1, 1]) {
    limb(m, length, [[0.22, 0.18, side * 0.07], [0.34, 0.2, side * 0.15], [0.42, 0.12, side * 0.13]], 0.035, 0.03, a, 8);
    m.ellipsoid(at(length, 0.46, 0.11, side * 0.11), [length * (side < 0 ? 0.09 : 0.07), length * 0.055, length * 0.045], () => mix(a, [0.3, 0.12, 0.3], 0.3), { rings: 8, sides: 10 });
    for (let k = 0; k < 2; k += 1) limb(m, length, [[0.16 - k * 0.05, 0.16, side * 0.08], [0.24 - k * 0.1, 0.24, side * 0.24], [0.28 - k * 0.14, 0.005, side * 0.36]], 0.022, 0.007, a, 6);
    limb(m, length, [[0.24, 0.24, side * 0.03], [0.32, 0.36, side * 0.05]], 0.009, 0.009, a, 5);
    m.ellipsoid(at(length, 0.325, 0.37, side * 0.051), [length * 0.016, length * 0.018, length * 0.014], () => [0.03, 0.03, 0.03], { rings: 5, sides: 7 });
  }
  return m.build();
}

function leafInsect(length: number, [, base, second, belly = base]: Look) {
  const m = new Mesher();
  const [a, b, c] = [rgb(base), rgb(second), rgb(belly)];
  m.tube(Array.from({ length: 20 }, (_, i) => at(length, 0.3 - (i / 19) * 0.8, 0.14 + (i / 19) * 0.05, 0)), (t) => [length * 0.012, length * 0.24 * Math.pow(Math.sin(Math.PI * (0.05 + t * 0.9)), 0.7)], (t, angle) => (Math.abs(Math.cos(angle)) < 0.12 ? c : Math.sin(t * 40) > 0.9 ? c : mix(a, b, Math.abs(Math.cos(angle)) * 0.6)), { sides: 18 });
  m.ellipsoid(at(length, 0.38, 0.14, 0), [length * 0.09, length * 0.03, length * 0.045], () => a, { rings: 8, sides: 10 });
  for (const side of [-1, 1]) for (const [x, reach] of [[0.32, 0.22], [0.1, 0.02], [-0.05, -0.18]] as const) {
    limb(m, length, [[x, 0.14, side * 0.03], [x + reach * 0.5, 0.17, side * 0.22], [x + reach, 0.005, side * 0.34]], 0.014, 0.007, b, 5);
    m.fin([at(length, x + reach * 0.15, 0.155, side * 0.07), at(length, x + reach * 0.4 + 0.05, 0.17, side * 0.15), at(length, x + reach * 0.5, 0.17, side * 0.23), at(length, x + reach * 0.4 - 0.05, 0.165, side * 0.14)].map((p) => [p.x, p.y, p.z] as [number, number, number]), () => b);
  }
  return m.build();
}

export const BUILDERS: Partial<Record<Family, (length: number, look: Look) => ReturnType<Mesher['build']>>> = {
  rodent, rabbit, beast, wallaby, bird, tortoise, scorpion, roach, snail, millipede, crab, leaf: leafInsect,
};
