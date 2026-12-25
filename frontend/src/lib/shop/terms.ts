/**
 * Mots cherchés dans un magasin pour chaque article. Ils ne s'affichent pas : ils suivent la langue
 * du magasin, pas celle de l'app (un francophone installé en Espagne cherche sur un site espagnol).
 */
import type { Aisle, ShopCountry } from './shops';

type Words = readonly [string, string, string, string, string, string];

const LANGUAGES = ['fr', 'en', 'de', 'es', 'it', 'pt'] as const;
export type ShopLanguage = (typeof LANGUAGES)[number];

const BY_COUNTRY: Record<ShopCountry, ShopLanguage> = { FR: 'fr', BE: 'fr', CH: 'de', DE: 'de', ES: 'es', IT: 'it', PT: 'pt', GB: 'en' };

export const shopLanguage = (country: ShopCountry): ShopLanguage => BY_COUNTRY[country];

/** Dans l'ordre de `LANGUAGES`. */
const TERMS = {
  // Bacs et supports
  aquarium: ['aquarium', 'fish tank aquarium', 'Aquarium', 'acuario', 'acquario', 'aquário'],
  terrarium: ['terrarium reptile', 'reptile terrarium', 'Terrarium Reptilien', 'terrario reptiles', 'terrario rettili', 'terrário répteis'],
  aquaterrarium: ['aquaterrarium tortue', 'turtle tank aquaterrarium', 'Aquaterrarium Schildkröten', 'acuaterrario tortugas', 'acquaterrario tartarughe', 'aquaterrário tartarugas'],
  small_mammal_cage: ['grande cage petits animaux', 'large small animal cage', 'großer Kleintierkäfig', 'jaula grande roedores', 'gabbia grande roditori', 'gaiola grande roedores'],
  bird_cage: ['grande cage oiseau', 'large bird cage', 'großer Vogelkäfig', 'jaula grande pájaros', 'gabbia grande uccelli', 'gaiola grande pássaros'],
  aviary: ['volière oiseau', 'bird aviary', 'Vogelvoliere', 'aviario pájaros', 'voliera uccelli', 'viveiro pássaros'],
  pond: ['bassin de jardin', 'garden pond', 'Gartenteich', 'estanque jardín', 'laghetto da giardino', 'lago de jardim'],
  aquarium_stand: ['meuble aquarium', 'aquarium stand cabinet', 'Aquarium Unterschrank', 'mueble acuario', 'mobile acquario', 'móvel aquário'],
  terrarium_stand: ['meuble terrarium', 'terrarium stand', 'Terrarium Unterschrank', 'mueble terrario', 'mobile terrario', 'móvel terrário'],
  // Eau
  filter: ['filtre aquarium', 'aquarium filter', 'Aquarium Filter', 'filtro acuario', 'filtro acquario', 'filtro aquário'],
  water_change: ['siphon aquarium changement eau', 'aquarium gravel cleaner siphon', 'Aquarium Mulmsauger', 'sifón acuario', 'sifone acquario', 'sifão aquário'],
  conditioner: ['conditionneur eau aquarium', 'aquarium water conditioner', 'Aquarium Wasseraufbereiter', 'acondicionador agua acuario', 'biocondizionatore acquario', 'condicionador água aquário'],
  sea_salt: ['sel marin aquarium', 'marine aquarium salt', 'Meersalz Aquarium', 'sal marina acuario', 'sale marino acquario', 'sal marinho aquário'],
  circulation_pump: ['pompe brassage aquarium', 'aquarium wavemaker pump', 'Strömungspumpe Aquarium', 'bomba circulación acuario', 'pompa di movimento acquario', 'bomba circulação aquário'],
  skimmer: ['écumeur aquarium marin', 'protein skimmer aquarium', 'Eiweißabschäumer Aquarium', 'skimmer acuario marino', 'schiumatoio acquario marino', 'escumador aquário marinho'],
  intake_guard: ['mousse aspiration filtre aquarium', 'aquarium filter intake sponge', 'Ansaugschutz Aquarium Filter', 'esponja prefiltro acuario', 'spugna prefiltro acquario', 'esponja pré-filtro aquário'],
  misting: ['brumisateur terrarium', 'reptile misting system', 'Terrarium Beregnung', 'nebulizador terrario', 'nebulizzatore terrario', 'nebulizador terrário'],
  water_test: ['test eau aquarium', 'aquarium water test kit', 'Aquarium Wassertest', 'test agua acuario', 'test acqua acquario', 'teste água aquário'],
  refractometer: ['réfractomètre aquarium', 'aquarium refractometer', 'Refraktometer Aquarium', 'refractómetro acuario', 'rifrattometro acquario', 'refratómetro aquário'],
  // Chaleur, lumière, mesures
  aquarium_heater: ['chauffage aquarium thermostat', 'aquarium heater', 'Aquarium Heizer', 'calentador acuario', 'riscaldatore acquario', 'aquecedor aquário'],
  terrarium_heating: ['chauffage terrarium', 'reptile heating', 'Terrarium Heizung', 'calefacción terrario', 'riscaldamento terrario', 'aquecimento terrário'],
  heat_lamp: ['lampe chauffante terrarium', 'reptile basking bulb', 'Wärmelampe Terrarium', 'lámpara calor terrario', 'lampada riscaldante terrario', 'lâmpada aquecimento terrário'],
  thermostat: ['thermostat terrarium', 'reptile thermostat', 'Thermostat Terrarium', 'termostato terrario', 'termostato terrario', 'termóstato terrário'],
  uvb: ['éclairage UVB terrarium', 'reptile UVB light', 'UVB Lampe Terrarium', 'lámpara UVB terrario', 'lampada UVB terrario', 'lâmpada UVB terrário'],
  led: ['rampe LED aquarium', 'aquarium LED light', 'Aquarium LED Beleuchtung', 'pantalla LED acuario', 'plafoniera LED acquario', 'calha LED aquário'],
  timer: ['programmateur prise électrique', 'plug in timer socket', 'Zeitschaltuhr Steckdose', 'temporizador enchufe', 'timer presa elettrica', 'temporizador tomada'],
  aquarium_thermometer: ['thermomètre aquarium', 'aquarium thermometer', 'Aquarium Thermometer', 'termómetro acuario', 'termometro acquario', 'termómetro aquário'],
  terrarium_thermometer: ['thermomètre hygromètre terrarium', 'reptile thermometer hygrometer', 'Thermometer Hygrometer Terrarium', 'termómetro higrómetro terrario', 'termometro igrometro terrario', 'termómetro higrómetro terrário'],
  room_thermometer: ['thermomètre hygromètre intérieur', 'indoor thermometer hygrometer', 'Thermometer Hygrometer innen', 'termómetro higrómetro interior', 'termometro igrometro interno', 'termómetro higrómetro interior'],
  // Sols
  aquarium_gravel: ['gravier fin aquarium', 'fine aquarium gravel', 'feiner Aquarienkies', 'grava fina acuario', 'ghiaino fine acquario', 'areão fino aquário'],
  aquarium_sand: ['sable aquarium', 'aquarium sand', 'Aquariumsand', 'arena acuario', 'sabbia acquario', 'areia aquário'],
  aquatic_soil: ['sol nutritif aquarium', 'aquarium soil substrate', 'Aquarium Soil Bodengrund', 'sustrato nutritivo acuario', 'fondo fertile acquario', 'substrato nutritivo aquário'],
  terrarium_substrate: ['substrat terrarium', 'reptile substrate', 'Terrarium Bodengrund', 'sustrato terrario', 'substrato terrario', 'substrato terrário'],
  terrarium_sand: ['sable terrarium', 'reptile sand substrate', 'Terrariensand', 'arena terrario', 'sabbia terrario', 'areia terrário'],
  coco: ['fibre de coco terrarium', 'coco fibre reptile substrate', 'Kokosfaser Terrarium', 'fibra de coco terrario', 'fibra di cocco terrario', 'fibra de coco terrário'],
  cypress: ['copeaux de cyprès terrarium', 'cypress mulch reptile', 'Zypressenmulch Terrarium', 'corteza ciprés terrario', 'corteccia cipresso terrario', 'casca cipreste terrário'],
  aspen: ['copeaux de tremble litière', 'aspen bedding', 'Espeneinstreu', 'viruta de álamo lecho', 'lettiera pioppo', 'aparas de choupo cama'],
  excavator_clay: ['argile à creuser terrarium', 'reptile excavator clay', 'Terrarium Höhlenbau Lehm', 'arcilla excavable terrario', 'argilla da scavo terrario', 'argila escavável terrário'],
  paper_bedding: ['litière papier rongeur', 'paper bedding small animals', 'Papiereinstreu Kleintiere', 'lecho de papel roedores', 'lettiera di carta roditori', 'cama de papel roedores'],
  leaf_litter: ['feuilles mortes terrarium', 'leaf litter terrarium', 'Laub Terrarium', 'hojas secas terrario', 'foglie secche terrario', 'folhas secas terrário'],
  catappa: ['feuilles catappa aquarium', 'catappa leaves aquarium', 'Seemandelbaumblätter Aquarium', 'hojas catappa acuario', 'foglie catappa acquario', 'folhas catappa aquário'],
  drainage: ['billes argile drainage terrarium', 'terrarium drainage layer', 'Terrarium Drainage Blähton', 'arcilla expandida drenaje terrario', 'argilla espansa drenaggio terrario', 'argila expandida drenagem terrário'],
  // Aménagement
  aquarium_plants: ['plantes aquarium vivantes', 'live aquarium plants', 'Aquarienpflanzen', 'plantas naturales acuario', 'piante vere acquario', 'plantas naturais aquário'],
  terrarium_plants: ['plantes vivantes terrarium', 'live terrarium plants', 'Terrarium Pflanzen lebend', 'plantas naturales terrario', 'piante vere terrario', 'plantas naturais terrário'],
  floating_plants: ['plantes flottantes aquarium', 'floating aquarium plants', 'Schwimmpflanzen Aquarium', 'plantas flotantes acuario', 'piante galleggianti acquario', 'plantas flutuantes aquário'],
  aquarium_moss: ['mousse de java aquarium', 'java moss aquarium', 'Javamoos Aquarium', 'musgo de java acuario', 'muschio di java acquario', 'musgo de java aquário'],
  aquarium_cave: ['grotte aquarium', 'aquarium cave', 'Aquarium Höhle', 'cueva acuario', 'grotta acquario', 'gruta aquário'],
  driftwood: ['racine aquarium', 'aquarium driftwood', 'Aquarium Wurzel', 'raíz tronco acuario', 'radice legno acquario', 'tronco raiz aquário'],
  smooth_rocks: ['galets aquarium', 'smooth aquarium stones', 'Aquarium Kieselsteine', 'piedras lisas acuario', 'ciottoli acquario', 'seixos aquário'],
  terrarium_hide: ['cachette reptile terrarium', 'reptile hide', 'Reptilien Versteck Höhle', 'escondite reptiles', 'nascondiglio rettili', 'esconderijo répteis'],
  humid_hide: ['cachette humide reptile', 'humid hide reptile', 'Wetbox Reptilien', 'cueva húmeda reptiles', 'tana umida rettili', 'toca húmida répteis'],
  turtle_platform: ['plateforme tortue aquatique', 'turtle basking platform', 'Schildkröteninsel Aquarium', 'plataforma tortuga acuática', 'piattaforma tartarughe acquatiche', 'plataforma tartaruga aquática'],
  basking_rock: ['pierre plate terrarium reptile', 'reptile basking rock', 'Sonnenplatz Stein Terrarium', 'roca plataforma terrario', 'roccia basking terrario', 'rocha plataforma terrário'],
  branches: ['branches terrarium', 'reptile climbing branches', 'Kletteräste Terrarium', 'ramas terrario', 'rami terrario', 'ramos terrário'],
  cork_bark: ['écorce de liège terrarium', 'cork bark reptile', 'Korkrinde Terrarium', 'corteza corcho terrario', 'corteccia sughero terrario', 'casca cortiça terrário'],
  terrarium_dish: ['gamelle eau reptile', 'reptile water dish', 'Wassernapf Reptilien', 'bebedero reptiles', 'ciotola acqua rettili', 'bebedouro répteis'],
  rodent_dish: ['gamelle céramique rongeur', 'small animal ceramic bowl', 'Keramiknapf Kleintiere', 'comedero cerámica roedores', 'ciotola ceramica roditori', 'taça cerâmica roedores'],
  rodent_hide: ['cachette bois rongeur', 'small animal wooden hide', 'Kleintier Holzhaus', 'casita madera roedores', 'casetta legno roditori', 'casinha madeira roedores'],
  rodent_branches: ['branches bois rongeur', 'small animal wood branches', 'Nagerholz Äste', 'ramas madera roedores', 'rami legno roditori', 'ramos madeira roedores'],
  wheel: ['roue hamster silencieuse', 'silent hamster wheel', 'Hamsterrad leise', 'rueda hámster silenciosa', 'ruota criceto silenziosa', 'roda hamster silenciosa'],
  perches: ['perchoir bois naturel oiseau', 'natural wood bird perch', 'Sitzstange Naturholz Vogel', 'percha madera natural pájaros', 'posatoio legno naturale uccelli', 'poleiro madeira natural pássaros'],
  // Chiens et chats
  dog_bed: ['panier chien', 'dog bed', 'Hundebett', 'cama perro', 'cuccia cane', 'cama cão'],
  cat_bed: ['panier chat', 'cat bed', 'Katzenbett', 'cama gato', 'cuccia gatto', 'cama gato'],
  dog_bowls: ['gamelle chien', 'dog bowl', 'Hundenapf', 'comedero perro', 'ciotola cane', 'comedouro cão'],
  cat_bowls: ['gamelle chat', 'cat bowl', 'Katzennapf', 'comedero gato', 'ciotola gatto', 'comedouro gato'],
  dog_toys: ['jouet chien', 'dog toys', 'Hundespielzeug', 'juguetes perro', 'giochi cane', 'brinquedos cão'],
  litter_tray: ['bac à litière chat', 'cat litter tray', 'Katzentoilette', 'arenero gato', 'lettiera gatto', 'caixa de areia gato'],
  scratching_post: ['griffoir chat', 'cat scratching post', 'Kratzbaum', 'rascador gato', 'tiragraffi gatto', 'arranhador gato'],
  // Autres animaux domestiques (`content/pet-equipment.ts`)
  nest_material: ['matériau nid rongeur', 'small animal nesting material', 'Nistmaterial Kleintiere', 'material nido roedores', 'materiale nido roditori', 'material ninho roedores'],
  gerbilarium: ['gerbilarium terrarium gerbille', 'gerbil tank gerbilarium', 'Gerbilarium Rennmaus', 'gerbilera terrario jerbos', 'gerbilario gerbilli', 'terrário gerbos'],
  dust_bath: ['sable de bain chinchilla', 'chinchilla bathing sand', 'Chinchilla Badesand', 'arena baño chinchilla', 'sabbia bagno cincillà', 'areia banho chinchila'],
  ferret_toys: ['jouet furet', 'ferret toys', 'Frettchen Spielzeug', 'juguetes hurón', 'giochi furetto', 'brinquedos furão'],
  bird_toys: ['jouet oiseau perruche', 'bird toys', 'Vogelspielzeug', 'juguetes pájaros', 'giochi uccelli', 'brinquedos pássaros'],
  coop: ['poulailler', 'chicken coop', 'Hühnerstall', 'gallinero', 'pollaio', 'galinheiro'],
  hen_perch: ['perchoir poule', 'chicken perch', 'Sitzstange Hühner', 'percha gallinas', 'posatoio galline', 'poleiro galinhas'],
  hen_nest: ['pondoir poule', 'chicken nest box', 'Legenest Hühner', 'nidal gallinas', 'nido galline', 'ninho galinhas'],
  hen_bedding: ['litière copeaux poulailler', 'chicken coop bedding', 'Einstreu Hühnerstall', 'lecho virutas gallinero', 'lettiera trucioli pollaio', 'cama aparas galinheiro'],
  hen_drinker: ['abreuvoir poule', 'chicken drinker', 'Hühnertränke', 'bebedero gallinas', 'abbeveratoio galline', 'bebedouro galinhas'],
  hen_feeder: ['mangeoire poule', 'chicken feeder', 'Futterautomat Hühner', 'comedero gallinas', 'mangiatoia galline', 'comedouro galinhas'],
  hen_fence: ['grillage soudé poulailler', 'welded mesh chicken run', 'Volierendraht punktgeschweißt', 'malla electrosoldada gallinero', 'rete elettrosaldata pollaio', 'rede eletrossoldada galinheiro'],
  tortoise_table: ['table tortue terrestre', 'tortoise table', 'Schildkrötentisch Landschildkröte', 'mesa tortuga de tierra', 'tavolo tartaruga terrestre', 'mesa tartaruga terrestre'],
  // Nourriture (`food.ts`)
  dog_food: ['croquettes pâtée chien', 'dog food', 'Hundefutter', 'comida perro', 'cibo cane', 'comida cão'],
  cat_food: ['croquettes pâtée chat', 'cat food', 'Katzenfutter', 'comida gato', 'cibo gatto', 'comida gato'],
  hen_feed: ['aliment complet poule pondeuse', 'layers pellets', 'Legehennen Alleinfutter', 'pienso gallinas ponedoras', 'mangime completo galline ovaiole', 'ração galinhas poedeiras'],
  parakeet_food: ['graines perruche', 'budgie parakeet food', 'Sittichfutter', 'comida periquitos', 'mangime pappagallini', 'comida periquitos'],
  canary_food: ['graines canari', 'canary finch food', 'Kanarienfutter', 'comida canarios', 'mangime canarini', 'comida canários'],
  fish_food: ['nourriture poisson aquarium', 'aquarium fish food', 'Zierfischfutter', 'comida peces acuario', 'mangime pesci acquario', 'comida peixes aquário'],
  betta_food: ['nourriture betta', 'betta food', 'Betta Futter', 'comida betta', 'mangime betta', 'comida betta'],
  goldfish_food: ['nourriture poisson rouge', 'goldfish food', 'Goldfischfutter', 'comida carpín dorado', 'mangime pesci rossi', 'comida peixe dourado'],
  marine_fish_food: ['nourriture poisson eau de mer', 'marine fish food', 'Meerwasserfische Futter', 'comida peces marinos', 'mangime pesci marini', 'comida peixes marinhos'],
  shrimp_food: ['nourriture crevette aquarium', 'shrimp food aquarium', 'Garnelenfutter', 'comida gambas acuario', 'mangime caridine', 'comida camarões aquário'],
  axolotl_food: ['nourriture axolotl', 'axolotl food', 'Axolotl Futter', 'comida ajolote', 'mangime axolotl', 'comida axolote'],
  turtle_food: ['nourriture tortue aquatique', 'aquatic turtle food', 'Wasserschildkröten Futter', 'comida tortuga acuática', 'mangime tartarughe acquatiche', 'comida tartaruga aquática'],
  crested_gecko_food: ['nourriture gecko à crête', 'crested gecko food', 'Kronengecko Futter', 'comida gecko crestado', 'cibo geco crestato', 'comida gecko crested'],
  feeder_insects: ['grillons', 'live crickets', 'Heimchen', 'grillo', 'grilli', 'grilos'],
  fruit_flies: ['drosophiles', 'fruit fly', 'Drosophila', 'drosophila', 'drosophila', 'mosca da fruta'],
  frozen_rodents: ['souris congelée', 'frozen mice', 'Frostmäuse', 'ratones congelados', 'topi congelati', 'ratos congelados'],
} as const satisfies Record<string, Words>;

/** Articles dont le nom se complète de celui de l'animal : « tunnel lapin », « tunnel furet ». */
const PRODUCTS = {
  cage: ['grande cage', 'large cage', 'großer Käfig', 'jaula grande', 'gabbia grande', 'gaiola grande'],
  run: ['enclos parc', 'playpen run', 'Freigehege', 'parque recinto', 'recinto', 'parque cercado'],
  hide: ['maison cachette', 'hideout house', 'Haus Versteck', 'casita escondite', 'casetta nascondiglio', 'casinha esconderijo'],
  toy: ['jouet à ronger', 'chew toy', 'Nagespielzeug', 'juguete para roer', 'gioco da rosicchiare', 'brinquedo para roer'],
  tunnel: ['tunnel', 'tunnel', 'Tunnel', 'túnel', 'tunnel', 'túnel'],
  litter: ['bac à litière', 'litter tray', 'Toilette', 'bandeja sanitaria', 'toilette angolare', 'caixa sanitária'],
  bedding: ['litière dépoussiérée', 'dust free bedding', 'staubfreie Einstreu', 'lecho sin polvo', 'lettiera depolverata', 'cama sem pó'],
  hammock: ['hamac', 'hammock', 'Hängematte', 'hamaca', 'amaca', 'cama de rede'],
  wheel: ['roue exercice', 'exercise wheel', 'Laufrad', 'rueda ejercicio', 'ruota', 'roda exercício'],
  nestbox: ['boîte nid bois', 'wooden nest box', 'Nistbox Holz', 'caja nido madera', 'casetta nido legno', 'caixa ninho madeira'],
  bowl: ['gamelle', 'bowl', 'Napf', 'comedero', 'ciotola', 'comedouro'],
  hay: ['foin', 'hay', 'Heu', 'heno', 'fieno', 'feno'],
  hayrack: ['râtelier à foin', 'hay rack', 'Heuraufe', 'henera', 'rastrelliera fieno', 'manjedoura feno'],
  food: ['nourriture', 'food', 'Futter', 'comida', 'cibo', 'comida'],
} as const satisfies Record<string, Words>;

const ANIMALS = {
  rabbit: ['lapin', 'rabbit', 'Kaninchen', 'conejo', 'coniglio', 'coelho'],
  guineapig: ['cochon d’Inde', 'guinea pig', 'Meerschweinchen', 'cobaya', 'porcellino d’India', 'porquinho da Índia'],
  rat: ['rat', 'rat', 'Ratte', 'rata', 'ratto', 'rato'],
  hamster: ['hamster', 'hamster', 'Hamster', 'hámster', 'criceto', 'hamster'],
  gerbil: ['gerbille', 'gerbil', 'Rennmaus', 'jerbo', 'gerbillo', 'gerbo'],
  chinchilla: ['chinchilla', 'chinchilla', 'Chinchilla', 'chinchilla', 'cincillà', 'chinchila'],
  degu: ['octodon', 'degu', 'Degu', 'degú', 'degu', 'degu'],
  ferret: ['furet', 'ferret', 'Frettchen', 'hurón', 'furetto', 'furão'],
} as const satisfies Record<string, Words>;

export type ShopTerm = keyof typeof TERMS | `${keyof typeof PRODUCTS}:${keyof typeof ANIMALS}`;
export const SHOP_TERMS = Object.keys(TERMS) as (keyof typeof TERMS)[];

export function searchWords(term: ShopTerm, language: ShopLanguage): string {
  const at = LANGUAGES.indexOf(language);
  if (!term.includes(':')) return TERMS[term as keyof typeof TERMS][at];
  const [product, animal] = term.split(':') as [keyof typeof PRODUCTS, keyof typeof ANIMALS];
  return `${PRODUCTS[product][at]} ${ANIMALS[animal][at]}`;
}

/** Un même mot désigne un autre produit selon le milieu : « gamelle » de chien ou de serpent. */
type Setting = 'aquarium' | 'terrarium' | 'rodent' | 'bird' | 'dog' | 'cat';

const AISLE_BY_CATEGORY: Record<string, Aisle> = {
  mammifère: 'mammals',
  oiseau: 'birds',
  poisson: 'aquarium',
  reptile: 'terrarium',
  amphibien: 'terrarium',
  insecte: 'terrarium',
  arachnide: 'terrarium',
};

/** Rayon d'une espèce, d'après la catégorie de sa fiche (`mammifère`, `reptile`…). */
export const aisleOfCategory = (category: string | null | undefined): Aisle | null => AISLE_BY_CATEGORY[category?.toLowerCase() ?? ''] ?? null;

function settingOf(categories: ReadonlySet<string>, aisle: Aisle | null): Setting | null {
  if (categories.has('jouet')) return 'dog';
  if (categories.has('litiere') || categories.has('griffoir')) return 'cat';
  if (aisle === 'mammals') return 'rodent';
  if (aisle === 'birds') return 'bird';
  if (categories.has('aquarium') || categories.has('aquaterrarium') || categories.has('bassin') || aisle === 'aquarium') return 'aquarium';
  if (aisle === 'terrarium' || categories.has('terrarium') || categories.has('vivarium')) return 'terrarium';
  return null;
}

/** Article de chaque catégorie de `/equipment`, selon le milieu. Absent : pas de lien plutôt qu'un lien à côté. */
const BY_EQUIPMENT: Record<string, ShopTerm | Partial<Record<Setting, ShopTerm>>> = {
  terrarium: 'terrarium',
  vivarium: 'terrarium',
  aquarium: 'aquarium',
  aquaterrarium: 'aquaterrarium',
  cage: { rodent: 'small_mammal_cage', bird: 'bird_cage' },
  voliere: 'aviary',
  bassin: 'pond',
  chauffage: { aquarium: 'aquarium_heater', terrarium: 'terrarium_heating' },
  uvb: 'uvb',
  substrat: { aquarium: 'aquarium_gravel', terrarium: 'terrarium_substrate', rodent: 'paper_bedding' },
  cachette: { aquarium: 'aquarium_cave', terrarium: 'terrarium_hide', rodent: 'rodent_hide' },
  gamelle: { terrarium: 'terrarium_dish', rodent: 'rodent_dish', dog: 'dog_bowls', cat: 'cat_bowls' },
  branche: { terrarium: 'branches', rodent: 'rodent_branches', bird: 'perches' },
  filtration: 'filter',
  plateforme: 'turtle_platform',
  thermostat: 'thermostat',
  thermometre: { aquarium: 'aquarium_thermometer', terrarium: 'terrarium_thermometer', rodent: 'room_thermometer', bird: 'room_thermometer' },
  couchage: { dog: 'dog_bed', cat: 'cat_bed' },
  jouet: { dog: 'dog_toys' },
  litiere: 'litter_tray',
  griffoir: 'scratching_post',
};

export function equipmentTerm(category: string, list: readonly { category: string }[], aisle: Aisle | null): ShopTerm | null {
  const found = BY_EQUIPMENT[category];
  if (!found || typeof found === 'string') return found ?? null;
  const setting = settingOf(new Set(list.map((item) => item.category)), aisle);
  return (setting && found[setting]) ?? null;
}

interface StudioContext {
  id?: string;
  group: string;
  layout: string;
}

const SUBSTRATE_TERMS: Record<string, Partial<Record<'aquarium' | 'other', ShopTerm>>> = {
  fine_gravel: { aquarium: 'aquarium_gravel' },
  sand: { aquarium: 'aquarium_sand', other: 'terrarium_sand' },
  aquatic_soil: { aquarium: 'aquatic_soil' },
  coco: { other: 'coco' },
  cypress: { other: 'cypress' },
  aspen: { other: 'aspen' },
  excavator_clay: { other: 'excavator_clay' },
  paper_bedding: { other: 'paper_bedding' },
  leaf_litter: { other: 'leaf_litter', aquarium: 'catappa' },
  topsoil_sand: { other: 'terrarium_substrate' },
  bioactive: { other: 'terrarium_substrate' },
};

type StudioSetting = 'aquarium' | 'turtle' | 'rodent' | 'terrarium' | 'bird' | 'yard' | 'tortoise';

const BY_STUDIO: Record<string, ShopTerm | Partial<Record<StudioSetting, ShopTerm>>> = {
  tank: 'aquarium',
  terrarium: { terrarium: 'terrarium', turtle: 'aquaterrarium', rodent: 'small_mammal_cage' },
  stand: { aquarium: 'aquarium_stand', turtle: 'aquarium_stand', terrarium: 'terrarium_stand', rodent: 'terrarium_stand' },
  filter: 'filter',
  water_change_kit: 'water_change',
  water_conditioner: 'conditioner',
  sea_salt: 'sea_salt',
  circulation_pump: 'circulation_pump',
  skimmer: 'skimmer',
  intake_guard: 'intake_guard',
  misting: 'misting',
  water_test: 'water_test',
  refractometer: 'refractometer',
  heater: 'aquarium_heater',
  room_heater: 'aquarium_heater',
  heat_lamp: 'heat_lamp',
  thermostat: 'thermostat',
  uvb: 'uvb',
  led: 'led',
  timer: 'timer',
  thermometer: { aquarium: 'aquarium_thermometer', turtle: 'aquarium_thermometer', terrarium: 'terrarium_thermometer', rodent: 'room_thermometer' },
  hygrometer: { terrarium: 'terrarium_thermometer', turtle: 'terrarium_thermometer', rodent: 'room_thermometer' },
  drainage_layer: 'drainage',
  leaf_litter: { aquarium: 'catappa', terrarium: 'leaf_litter' },
  live_plants: { aquarium: 'aquarium_plants', turtle: 'aquarium_plants', terrarium: 'terrarium_plants' },
  floating_plants: 'floating_plants',
  moss: { aquarium: 'aquarium_moss' },
  caves: { aquarium: 'aquarium_cave', terrarium: 'terrarium_hide' },
  driftwood: 'driftwood',
  smooth_rocks: 'smooth_rocks',
  hide_warm: 'terrarium_hide',
  hide_cool: 'terrarium_hide',
  hide_humid: 'humid_hide',
  basking_platform: { turtle: 'turtle_platform', terrarium: 'basking_rock' },
  climbing_branches: { terrarium: 'branches', rodent: 'rodent_branches' },
  cork_bark: 'cork_bark',
  water_dish: { terrarium: 'terrarium_dish', rodent: 'rodent_dish', tortoise: 'terrarium_dish' },
  feeder: { rodent: 'rodent_dish' },
  wheel: 'wheel',
  nest_box: { rodent: 'rodent_hide' },
  cage: { rodent: 'small_mammal_cage', bird: 'bird_cage' },
  aviary: { bird: 'aviary' },
  run: { tortoise: 'tortoise_table' },
  pond_basin: 'pond',
  terrarium_heating: 'terrarium_heating',
  hides: { aquarium: 'aquarium_cave', terrarium: 'terrarium_hide', rodent: 'rodent_hide' },
  shelter: { tortoise: 'terrarium_hide' },
  perches: { bird: 'perches', terrarium: 'branches' },
  toys: { bird: 'bird_toys' },
  chew_toys: { bird: 'bird_toys', rodent: 'rodent_branches' },
};

/**
 * Lignes de l'atelier qui ne s'achètent pas telles quelles : un réglage, un geste, une zone à
 * aménager. Les roches vivantes se choisissent en magasin d'aquariophilie, pas sur une recherche.
 */
export const NOT_FOR_SALE = [
  'live_rock', 'room_heat', 'large_water_area', 'land_area', 'vertical_cover', 'ventilation', 'secure_lid',
  'anchor_points', 'egg_site', 'pool', 'bird_bath', 'sand_bath', 'tunnels', 'hay', 'shelves', 'climbing_structure', 'shade', 'drinker', 'feeding_ledge', 'cycling', 'dry_run', 'vet_contact',
] as const;

/** Articles propres à une espèce : un poulailler ne se cherche pas comme une cage de rat. */
const BY_GENUS: Record<string, Record<string, ShopTerm>> = {
  oryctolagus: { run: 'run:rabbit', shelter: 'hide:rabbit', chew_toys: 'toy:rabbit', tunnels: 'tunnel:rabbit', drinker: 'bowl:rabbit', feeder: 'bowl:rabbit' },
  cavia: { cage: 'cage:guineapig', hides: 'hide:guineapig', water_dish: 'bowl:guineapig', feeder: 'bowl:guineapig' },
  mustela: { cage: 'cage:ferret', water_dish: 'bowl:ferret', feeder: 'bowl:ferret' },
  rattus: { cage: 'cage:rat', water_dish: 'bowl:rat', feeder: 'bowl:rat' },
  phodopus: { cage: 'cage:hamster', hides: 'hide:hamster', wheel: 'wheel:hamster', sand_bath: 'dust_bath' },
  meriones: { cage: 'gerbilarium', chew_toys: 'toy:gerbil' },
  chinchilla: { cage: 'cage:chinchilla', hides: 'hide:chinchilla' },
  octodon: { cage: 'cage:degu', sand_bath: 'dust_bath', chew_toys: 'toy:degu' },
  gallus: { run: 'hen_fence', shelter: 'coop', perches: 'hen_perch', nest_box: 'hen_nest', drinker: 'hen_drinker', feeder: 'hen_feeder' },
};

/** Article d'une ligne de l'atelier d'habitat, ou `null` si rien ne s'y achète. */
export function studioTerm(species: StudioContext, code: string, substrates: readonly string[] = []): ShopTerm | null {
  const aquatic = species.layout === 'freshwater' || species.layout === 'marine' || species.layout === 'pond';
  if (code === 'substrate') {
    // Le premier type est celui que la fiche place en tête.
    return SUBSTRATE_TERMS[substrates[0]]?.[aquatic ? 'aquarium' : 'other'] ?? null;
  }
  const own = BY_GENUS[species.id?.split('_')[0] ?? '']?.[code];
  if (own) return own;
  const found = BY_STUDIO[code];
  if (!found || typeof found === 'string') return found ?? null;
  return found[aquatic ? 'aquarium' : settingOfStudio(species)] ?? null;
}

function settingOfStudio({ layout, group }: StudioContext): StudioSetting {
  if (layout === 'paludarium') return 'turtle';
  if (layout === 'enclosure') return group === 'reptile' ? 'tortoise' : 'yard';
  if (group === 'bird') return 'bird';
  return group === 'mammal' ? 'rodent' : 'terrarium';
}

/** Rayon d'une espèce de l'atelier. */
export const studioAisle = (species: StudioContext): Aisle =>
  species.group === 'mammal' ? 'mammals' : species.group === 'bird' ? 'birds' : species.layout === 'pond' || species.layout === 'freshwater' || species.layout === 'marine' ? 'aquarium' : 'terrarium';
