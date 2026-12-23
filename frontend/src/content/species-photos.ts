/**
 * Correspondance éditoriale entre taxons exacts et photos déjà vérifiées dans `photos.ts`.
 * Les races partagent le nom latin de leur espèce : elles ne reçoivent une photo que si leur nom
 * vernaculaire identifie exactement la race photographiée.
 */
import { PHOTOS, photoSources, type PhotoKey } from './photos';
import type { SpeciesPhoto } from '@/lib/species';

type CuratedTaxon = { latin: string; names: readonly string[]; photo: PhotoKey; nameMayBeMissing?: boolean };
type RemoteCuratedTaxon = {
  latin: string;
  names: readonly string[];
  photo: PhotoKey;
};

const TAXA: readonly CuratedTaxon[] = [
  { latin: 'Canis familiaris', names: ['chien', 'chien domestique'], photo: 'dogRiver', nameMayBeMissing: true },
  { latin: 'Canis lupus familiaris', names: ['golden retriever'], photo: 'dogGoldenRetriever' },
  { latin: 'Felis catus', names: ['chat domestique'], photo: 'catStraw', nameMayBeMissing: true },
  { latin: 'Oryctolagus cuniculus', names: ['lapin de garenne', 'lapin domestique'], photo: 'rabbitStraw', nameMayBeMissing: true },
  { latin: 'Nymphicus hollandicus', names: ['perruche calopsite', 'perruche calopsitte'], photo: 'cockatiels' },
  { latin: 'Melopsittacus undulatus', names: ['perruche ondulée'], photo: 'budgerigars' },
  { latin: 'Eublepharis macularius', names: ['gecko léopard'], photo: 'eublepharis-macularius' },
  { latin: 'Pogona vitticeps', names: ['agame barbu', 'dragon barbu'], photo: 'pogona-vitticeps' },
  { latin: 'Paracheirodon innesi', names: ['néon bleu (tétra néon)', 'tétra néon'], photo: 'neonTetra' },
  { latin: 'Equus caballus', names: ['cheval domestique'], photo: 'equus-caballus' },
  { latin: 'Gallus gallus domesticus', names: ['poule domestique'], photo: 'gallus-gallus-domesticus' },
  { latin: 'Cavia porcellus', names: ['cochon d\'inde'], photo: 'cavia-porcellus' },
  { latin: 'Mesocricetus auratus', names: ['hamster doré'], photo: 'syrianHamster' },
  { latin: 'Mustela putorius furo', names: ['furet', 'furet domestique'], photo: 'ferret' },
  { latin: 'Chinchilla lanigera', names: ['chinchilla'], photo: 'chinchilla' },
  { latin: 'Mus musculus domesticus', names: ['souris domestique'], photo: 'domesticMouse' },
  { latin: 'Rattus norvegicus domesticus', names: ['rat domestique'], photo: 'domesticRat' },
  { latin: 'Serinus canaria domestica', names: ['canari'], photo: 'canary' },
  { latin: 'Psittacus erithacus', names: ['perroquet gris d\'afrique', 'perroquet gris du gabon'], photo: 'africanGrey' },
  { latin: 'Boa constrictor', names: ['boa constricteur', 'boa constrictor'], photo: 'boaConstrictor' },
  { latin: 'Python regius', names: ['python royal'], photo: 'ballPython' },
  { latin: 'Iguana iguana', names: ['iguane vert'], photo: 'iguana-iguana' },
  { latin: 'Trachemys scripta elegans', names: ['tortue à oreilles rouges'], photo: 'trachemys-scripta-elegans' },
  { latin: 'Chamaeleo calyptratus', names: ['caméléon casqué'], photo: 'veiledChameleon' },
  { latin: 'Ambystoma mexicanum', names: ['axolotl'], photo: 'axolotl' },
  { latin: 'Carassius auratus', names: ['poisson rouge'], photo: 'goldfish' },
  { latin: 'Betta splendens', names: ['combattant (betta)', 'poisson combattant (betta)'], photo: 'betta-splendens' },
  { latin: 'Poecilia reticulata', names: ['guppy'], photo: 'guppy' },
  { latin: 'Carausius morosus', names: ['phasme bâton'], photo: 'carausius-morosus' },
  { latin: 'Gromphadorhina portentosa', names: ['blatte de madagascar'], photo: 'hissingCockroach' },
  { latin: 'Pandinus imperator', names: ['scorpion empereur'], photo: 'pandinus-imperator' },
  { latin: 'Lithobates catesbeianus', names: ['grenouille taureau'], photo: 'bullfrog' },
  { latin: 'Phodopus sungorus', names: ['hamster russe'], photo: 'phodopus-sungorus' },
  { latin: 'Phodopus campbelli', names: ['hamster de campbell'], photo: 'campbellHamster' },
  { latin: 'Phodopus roborovskii', names: ['hamster roborovski'], photo: 'phodopus-roborovskii' },
  { latin: 'Correlophus ciliatus', names: ['gecko à crête'], photo: 'correlophus-ciliatus' },
  { latin: 'Furcifer pardalis', names: ['caméléon panthère'], photo: 'furcifer-pardalis' },
  { latin: 'Testudo hermanni', names: ['tortue hermann', 'tortue d\'hermann'], photo: 'hermannTortoise' },
  { latin: 'Psittacula krameri', names: ['perruche à collier'], photo: 'psittacula-krameri' },
  { latin: 'Agapornis fischeri', names: ['inséparable fischer', 'inséparable de fischer'], photo: 'fischerLovebird' },
  // Le catalogue nomme aussi cette espèce par son binôme : la normalisation retire ce doublon.
  { latin: 'Ara ararauna', names: ['ara ararauna'], photo: 'ara-ararauna', nameMayBeMissing: true },
  { latin: 'Pterophyllum scalare', names: ['scalaire'], photo: 'angelfish' },
  { latin: 'Danio rerio', names: ['danio zébré'], photo: 'danio-rerio' },
  { latin: 'Mikrogeophagus ramirezi', names: ['cichlidé de ramirezi', 'ramirezi'], photo: 'ramirezi' },
  { latin: 'Agalychnis callidryas', names: ['rainette aux yeux rouges'], photo: 'redEyedTreeFrog' },
  { latin: 'Dendrobates tinctorius', names: ['dendrobate', 'dendrobate à tapirer'], photo: 'dendrobates-tinctorius' },
  { latin: 'Neocaridina davidi', names: ['crevette red cherry'], photo: 'cherryShrimp' },
  { latin: 'Caridina multidentata', names: ['crevette amano'], photo: 'amanoShrimp' },
  { latin: 'Ovis aries', names: ['mouton'], photo: 'sheep' },
  { latin: 'Equus asinus', names: ['âne'], photo: 'donkey' },
  { latin: 'Atelerix albiventris', names: ['hérisson africain'], photo: 'africanHedgehog' },
];

/**
 * Autres taxons exacts vérifiés visuellement sur leur page de fichier Wikimedia Commons.
 * Les photos sont hébergées localement ; chaque entrée conserve le crédit et la licence
 * explicite de la page source.
 */
const REMOTE_TAXA: readonly RemoteCuratedTaxon[] = [
  {
    latin: 'Brachypelma smithi', names: ['tarentule mexicaine à genoux rouges'],
    photo: 'tarantulaMexicanRedKnee',
  },
  {
    latin: 'Testudo graeca', names: ['tortue grecque'],
    photo: 'greekTortoise',
  },
  {
    latin: 'Testudo marginata', names: ['tortue bordée'],
    photo: 'marginatedTortoise',
  },
  {
    latin: 'Pantherophis guttatus', names: ['serpent des blés'],
    photo: 'cornSnake',
  },
  {
    latin: 'Lampropeltis getula', names: ['couleuvre royale'],
    photo: 'lampropeltis-getula',
  },
  {
    latin: 'Varanus exanthematicus', names: ['varan des steppes'],
    photo: 'savannahMonitor',
  },
  {
    latin: 'Corydoras panda', names: ['corydoras panda'],
    photo: 'pandaCorydoras',
  },
  {
    latin: 'Corydoras aeneus', names: ['corydoras bronze'],
    photo: 'bronzeCorydoras',
  },
  {
    latin: 'Xiphophorus maculatus', names: ['platy'],
    photo: 'xiphophorus-maculatus',
  },
  {
    latin: 'Bombina orientalis', names: ['crapaud à ventre de feu'],
    photo: 'bombina-orientalis',
  },
  {
    latin: 'Hymenopus coronatus', names: ['mante orchidée'],
    photo: 'hymenopus-coronatus',
  },
  { latin: 'Brachypelma albopilosum', names: ['tarentule du curacao'], photo: 'curlyHairTarantula' },
  { latin: 'Agapornis roseicollis', names: ['inséparable rosâtre'], photo: 'rosyFacedLovebird' },
  { latin: 'Taeniopygia guttata', names: ['diamant mandarin'], photo: 'zebraFinch' },
  { latin: 'Poecilia sphenops', names: ['molly noire'], photo: 'poecilia-sphenops' },
  { latin: 'Hyla cinerea', names: ['rainette arboricole verte'], photo: 'greenTreefrog' },
  { latin: 'Meriones unguiculatus', names: ['gerbille'], photo: 'mongolianGerbil' },
  { latin: 'Octodon degus', names: ['dègue du chili'], photo: 'chileanDegu' },
  { latin: 'Amazona aestiva', names: ['amazone à front bleu'], photo: 'amazona-aestiva' },
  { latin: 'Amazona albifrons', names: ['amazone à front blanc'], photo: 'whiteFrontedAmazon' },
  { latin: 'Cacatua alba', names: ['cacatoès blanc'], photo: 'whiteCockatoo' },
  { latin: 'Phelsuma grandis', names: ['gecko géant de madagascar'], photo: 'madagascarGiantDayGecko' },
  { latin: 'Litoria caerulea', names: ['rainette de white'], photo: 'whitesTreeFrog' },
  { latin: 'Hydrochoerus hydrochaeris', names: ['capybara'], photo: 'capybara' },
  { latin: 'Gekko gecko', names: ['gecko tokay'], photo: 'gekko-gecko' },
  { latin: 'Suricata suricatta', names: ['suricate'], photo: 'meerkat' },
  { latin: 'Eclectus roratus', names: ['éclectus'], photo: 'eclectus' },
  { latin: 'Dromaius novaehollandiae', names: ['émeu'], photo: 'emu' },
  { latin: 'Pavo cristatus', names: ['paon bleu'], photo: 'bluePeafowl' },
  { latin: 'Chrysolophus pictus', names: ['faisan doré'], photo: 'goldenPheasant' },
  { latin: 'Chloebia gouldiae', names: ['gouldien'], photo: 'gouldianFinch' },
  { latin: 'Ceratophrys ornata', names: ['grenouille cornue'], photo: 'ornateHornedFrog' },
  { latin: 'Andrias japonicus', names: ['salamandre géante du japon'], photo: 'japaneseGiantSalamander' },
  { latin: 'Phyllium philippinicum', names: ['phasme feuille'], photo: 'leafInsect' },
  { latin: 'Achatina fulica', names: ['escargot géant africain'], photo: 'giantAfricanSnail' },
  { latin: 'Archispirostreptus gigas', names: ['mille-pattes géant'], photo: 'giantMillipede' },
  { latin: 'Salamandra salamandra', names: ['salamandre tachetée'], photo: 'fireSalamander' },
  { latin: 'Dyscophus antongilii', names: ['grenouille tomate'], photo: 'tomatoFrog' },
  { latin: 'Dendrobates leucomelas', names: ['dendrobate lépreux'], photo: 'bumblebeePoisonFrog' },
  { latin: 'Ceratophrys cranwelli', names: ['grenouille cornue de cranwell'], photo: 'ceratophrys-cranwelli' },
  { latin: 'Phelsuma madagascariensis', names: ['gecko diurne de madagascar'], photo: 'phelsumaMadagascar' },
  { latin: 'Uroplatus phantasticus', names: ['gecko satanique'], photo: 'satanicLeafTailedGecko' },
  { latin: 'Iguana delicatissima', names: ['iguane des petites antilles'], photo: 'iguana-delicatissima' },
  { latin: 'Anolis carolinensis', names: ['anole vert'], photo: 'anolis-carolinensis' },
  { latin: 'Anolis equestris', names: ['anole de cuba'], photo: 'knightAnole' },
  { latin: 'Basiliscus plumifrons', names: ['basilic vert'], photo: 'greenBasilisk' },
  { latin: 'Trioceros jacksonii', names: ['caméléon de jackson'], photo: 'jacksonsChameleon' },
  { latin: 'Calumma parsonii', names: ['caméléon de parson'], photo: 'parsonsChameleon' },
  { latin: 'Varanus komodoensis', names: ['varan de komodo'], photo: 'varanus-komodoensis' },
  { latin: 'Salvator merianae', names: ['téju noir et blanc'], photo: 'salvator-merianae' },
  { latin: 'Chlamydosaurus kingii', names: ['lézard à collerette'], photo: 'chlamydosaurus-kingii' },
  { latin: 'Timon lepidus', names: ['lézard ocellé'], photo: 'ocellatedLizard' },
  { latin: 'Corallus caninus', names: ['boa émeraude'], photo: 'emeraldTreeBoa' },
  { latin: 'Lampropeltis triangulum', names: ['couleuvre faux-corail'], photo: 'milkSnake' },
  { latin: 'Heterodon nasicus', names: ['couleuvre à nez plat'], photo: 'hognoseSnake' },
  { latin: 'Hyphessobrycon herbertaxelrodi', names: ['néon noir'], photo: 'blackNeonTetra' },
  { latin: 'Hyphessobrycon pulchripinnis', names: ['tétra citron'], photo: 'lemonTetra' },
  { latin: 'Nematobrycon palmeri', names: ['tétra empereur'], photo: 'emperorTetra' },
  { latin: 'Phenacogrammus interruptus', names: ['tétra du congo'], photo: 'congoTetra' },
  { latin: 'Hyphessobrycon megalopterus', names: ['tétra fantôme noir'], photo: 'blackPhantomTetra' },
  { latin: 'Astronotus ocellatus', names: ['oscar'], photo: 'oscarCichlid' },
  { latin: 'Rocio octofasciata', names: ['cichlidé de jack dempsey'], photo: 'jackDempseyCichlid' },
  { latin: 'Amphilophus citrinellus', names: ['cichlidé perroquet'], photo: 'parrotCichlid' },
  { latin: 'Cyphotilapia frontosa', names: ['cichlidé frontosa'], photo: 'frontosaCichlid' },
  { latin: 'Metriaclima zebra', names: ['cichlidé zèbre'], photo: 'zebraCichlid' },
  { latin: 'Labidochromis caeruleus', names: ['cichlidé jaune'], photo: 'yellowLabCichlid' },
  { latin: 'Puntius titteya', names: ['barbu cerise'], photo: 'cherryBarb' },
  { latin: 'Puntigrus tetrazona', names: ['barbu de sumatra'], photo: 'tigerBarb' },
  { latin: 'Aonyx cinereus', names: ['loutre naine asiatique'], photo: 'smallClawedOtter' },
  { latin: 'Neovison vison', names: ['vison américain'], photo: 'americanMink' },
  { latin: 'Lagidium viscacia', names: ['viscache des andes'], photo: 'vizcacha' },
  { latin: 'Monodelphis domestica', names: ['opossum pygmée'], photo: 'monodelphis-domestica' },
  { latin: 'Micromys minutus', names: ['souris des moissons'], photo: 'harvestMouse' },
  { latin: 'Callithrix jacchus', names: ['ouistiti'], photo: 'commonMarmoset' },
  { latin: 'Dasyprocta leporina', names: ['agouti'], photo: 'agouti' },
  { latin: 'Dolichotis patagonum', names: ['mara'], photo: 'mara' },
  { latin: 'Diopsittaca nobilis', names: ['ara noble'], photo: 'diopsittaca-nobilis' },
  { latin: 'Pyrrhura molinae', names: ['conure à joues vertes'], photo: 'greenCheekedConure' },
  { latin: 'Aratinga solstitialis', names: ['conure soleil'], photo: 'aratinga-solstitialis' },
  { latin: 'Eolophus roseicapilla', names: ['cacatoès rosalbin'], photo: 'galah' },
  { latin: 'Lonchura oryzivora', names: ['padda de java'], photo: 'lonchura-oryzivora' },
  { latin: 'Cardinalis cardinalis', names: ['cardinal rouge'], photo: 'cardinalis-cardinalis' },
  { latin: 'Aix galericulata', names: ['canard mandarin'], photo: 'mandarinDuck' },
  { latin: 'Sciurus vulgaris', names: ['écureuil roux européen'], photo: 'redSquirrel' },
  { latin: 'Procyon lotor', names: ['raton laveur'], photo: 'raccoon' },
  { latin: 'Nasua nasua', names: ['coati'], photo: 'coati' },
  { latin: 'Leptailurus serval', names: ['serval'], photo: 'serval' },
  { latin: 'Genetta genetta', names: ['genette'], photo: 'genet' },
  { latin: 'Lutra lutra', names: ['loutre'], photo: 'europeanOtter' },
  { latin: 'Petaurus breviceps', names: ['phalanger volant'], photo: 'sugarGlider' },
  { latin: 'Pteromys volans', names: ['écureuil volant'], photo: 'flyingSquirrel' },
  { latin: 'Manis pentadactyla', names: ['pangolin asiatique'], photo: 'chinesePangolin' },
  { latin: 'Vicugna pacos', names: ['alpaga'], photo: 'alpaca' },
  { latin: 'Ara macao', names: ['ara macao', 'ara rouge'], photo: 'scarletMacaw' },
  { latin: 'Ara militaris', names: ['ara militaire'], photo: 'ara-militaris' },
  { latin: 'Cacatua galerita', names: ['cacatoès à huppe jaune'], photo: 'sulphurCrestedCockatoo' },
  { latin: 'Poicephalus senegalus', names: ['perroquet youyou'], photo: 'senegalParrot' },
  { latin: 'Bubo bubo', names: ['grand-duc d’europe', "grand-duc d'europe"], photo: 'europeanEagleOwl' },
  { latin: 'Paracheirodon axelrodi', names: ['néon cardinalis'], photo: 'cardinalTetra' },
  { latin: 'Symphysodon discus', names: ['discus'], photo: 'discus' },
  { latin: 'Amatitlania nigrofasciata', names: ['cichlidé convict'], photo: 'convictCichlid' },
  { latin: 'Pethia conchonius', names: ['barbu rosé'], photo: 'rosyBarb' },
  { latin: 'Devario aequipinnatus', names: ['danio géant'], photo: 'giantDanio' },
  { latin: 'Xiphophorus hellerii', names: ['xipho'], photo: 'xiphophorus-hellerii' },
  { latin: 'Corydoras sterbai', names: ['corydoras sterbai'], photo: 'sterbaiCorydoras' },
  // Le fichier Commons utilise le nom générique accepté Macrotocinclus affinis, synonyme du nom
  // du catalogue Otocinclus affinis : il s’agit bien du même taxon.
  { latin: 'Otocinclus affinis', names: ['otocinclus'], photo: 'otocinclus' },
  { latin: 'Ancistrus cirrhosus', names: ['ancistrus'], photo: 'ancistrus-cirrhosus' },
  { latin: 'Pantodon buchholzi', names: ['poisson-papillon'], photo: 'butterflyfish' },
  { latin: 'Toxotes jaculatrix', names: ['poisson-archer'], photo: 'archerfish' },
  { latin: 'Gnathonemus petersii', names: ['poisson éléphant'], photo: 'gnathonemus-petersii' },
  { latin: 'Lama glama', names: ['lama'], photo: 'llama' },
  { latin: 'Lemur catta', names: ['lemur catta'], photo: 'ringTailedLemur' },
  { latin: 'Notamacropus rufogriseus', names: ['wallaby de bennett'], photo: 'bennettsWallaby' },
  { latin: 'Ovibos moschatus', names: ['bœuf musqué'], photo: 'muskOx' },
  { latin: 'Cervus nippon', names: ['cerf sika'], photo: 'cervus-nippon' },
  { latin: 'Dama dama', names: ['daim'], photo: 'dama-dama' },
  { latin: 'Neopsephotus bourkii', names: ['perruche de bourke'], photo: 'bourkesParakeet' },
  { latin: 'Estrilda caerulescens', names: ['astrild à pointe'], photo: 'lavenderWaxbill' },
  { latin: 'Emberiza cioides', names: ['bruant du japon'], photo: 'japaneseBunting' },
  { latin: 'Geopelia cuneata', names: ['colombe diamant'], photo: 'diamondDove' },
  { latin: 'Anas platyrhynchos', names: ['canard colvert'], photo: 'mallard' },
  { latin: 'Aix sponsa', names: ['canard carolin'], photo: 'woodDuck' },
  { latin: 'Coturnix japonica', names: ['caille du japon'], photo: 'coturnix-japonica' },
  { latin: 'Cygnus olor', names: ['cygne tuberculé'], photo: 'muteSwan' },
  { latin: 'Ramphastos toco', names: ['toucan toco'], photo: 'tocoToucan' },
  { latin: 'Orycteropus afer', names: ['oryctérope du cap'], photo: 'aardvark' },
  { latin: 'Potos flavus', names: ['kinkajou'], photo: 'kinkajou' },
  { latin: 'Sciurus carolinensis', names: ['écureuil gris'], photo: 'greySquirrel' },
  { latin: 'Saguinus oedipus', names: ['tamarin'], photo: 'saguinus-oedipus' },
  { latin: 'Caracal caracal', names: ['caracal'], photo: 'caracal' },
  { latin: 'Leopardus pardalis', names: ['ocelot'], photo: 'ocelot' },
  { latin: 'Arctictis binturong', names: ['binturong'], photo: 'arctictis-binturong' },
  { latin: 'Herpestes ichneumon', names: ['mangouste'], photo: 'egyptianMongoose' },
  { latin: 'Hystrix cristata', names: ['porc-épic'], photo: 'crestedPorcupine' },
  { latin: 'Cuniculus paca', names: ['paca'], photo: 'cuniculus-paca' },
  { latin: 'Neophema pulchella', names: ['perruche turquoisine'], photo: 'neophema-pulchella' },
  { latin: 'Agapornis personatus', names: ['inséparable masqué'], photo: 'agapornis-personatus' },
  { latin: 'Trichoglossus moluccanus', names: ['lori de swainson'], photo: 'rainbowLorikeet' },
  { latin: 'Amphiprion ocellaris', names: ['poisson-clown orange'], photo: 'orangeClownfish' },
  { latin: 'Cyprinus rubrofuscus', names: ['koi'], photo: 'cyprinus-rubrofuscus' },
  // Commons nomme encore cette espèce Colisa lalia, synonyme de Trichogaster lalius.
  { latin: 'Trichogaster lalius', names: ['gourami nain'], photo: 'dwarfGourami' },
  { latin: 'Aphyosemion australe', names: ['killie'], photo: 'australeKillifish' },
  { latin: 'Kryptopterus vitreolus', names: ['poisson-chat de verre'], photo: 'kryptopterus-vitreolus' },
  { latin: 'Bufo bufo', names: ['crapaud commun'], photo: 'commonToad' },
  { latin: 'Xenopus laevis', names: ['xénope lisse'], photo: 'xenopus-laevis' },
  { latin: 'Hyla arborea', names: ['rainette à doigts de cuivre'], photo: 'europeanTreefrog' },
  { latin: 'Rhinella marina', names: ['crapaud buffle'], photo: 'rhinella-marina' },
  { latin: 'Oophaga pumilio', names: ['grenouille de dart'], photo: 'strawberryDartFrog' },
  { latin: 'Mantis religiosa', names: ['mante religieuse'], photo: 'prayingMantis' },
  { latin: 'Theraphosa blondi', names: ['tarentule goliath'], photo: 'theraphosa-blondi' },
  { latin: 'Grammostola rosea', names: ['tarentule de gordon'], photo: 'grammostola-rosea' },
  { latin: 'Coenobita clypeatus', names: ["bernard-l'ermite terrestre"], photo: 'coenobita-clypeatus' },
  { latin: 'Porcellio laevis', names: ['cloporte géant'], photo: 'porcellio-laevis' },

  { latin: 'Dendrobates auratus', names: ['dendrobate à ventre tacheté'], photo: 'dendrobatesAuratus' },
  { latin: 'Dendrobates azureus', names: ['dendrobate bleu'], photo: 'dendrobatesAzureus' },
  { latin: 'Pelophylax kl. esculentus', names: ['grenouille verte'], photo: 'edibleFrog' },
  { latin: 'Triturus cristatus', names: ['triton crêté'], photo: 'crestedNewt' },
  { latin: 'Ichthyosaura alpestris', names: ['triton alpestre'], photo: 'alpineNewt' },
  { latin: 'Hyalinobatrachium valerioi', names: ['grenouille de verre'], photo: 'hyalinobatrachium-valerioi' },
  { latin: 'Ameerega trivittata', names: ['grenouille venimeuse de l’amazone'], photo: 'amazonPoisonFrog' },
  { latin: 'Poecilia latipinna', names: ['molly voile'], photo: 'sailfinMolly' },
  // Le nom sous lequel Commons classe cette espèce est Trichopodus trichopterus.
  { latin: 'Trichogaster trichopterus', names: ['gourami bleu'], photo: 'trichogaster-trichopterus' },
  { latin: 'Apistogramma cacatuoides', names: ['apistogramma cacatuoides'], photo: 'cockatooDwarfCichlid' },
  { latin: 'Hyphessobrycon anisitsi', names: ['tétras de buenos aires'], photo: 'hyphessobrycon-anisitsi' },
  { latin: 'Brachypelma auratum', names: ['tarentule mexicaine à genoux oranges'], photo: 'brachypelma-auratum' },
  { latin: 'Avicularia avicularia', names: ['tarentule à pattes roses'], photo: 'avicularia-avicularia' },
  { latin: 'Lasiodora parahybana', names: ['tarentule saumonée'], photo: 'lasiodora-parahybana' },
  { latin: 'Helix pomatia', names: ['escargot de bourgogne'], photo: 'burgundySnail' },
  { latin: 'Agama agama', names: ['agame à tête rouge'], photo: 'agama-agama' },
  { latin: 'Alligator mississippiensis', names: ['alligator d\'amérique'], photo: 'alligator-mississippiensis' },
  { latin: 'Anaxyrus fowleri', names: ['crapaud de fowler'], photo: 'anaxyrus-fowleri' },
  { latin: 'Androctonus australis', names: ['scorpion à queue jaune'], photo: 'androctonus-australis' },
  { latin: 'Anguis fragilis', names: ['orvet fragile'], photo: 'anguis-fragilis' },
  { latin: 'Anser anser domesticus', names: ['oie domestique'], photo: 'anser-anser-domesticus' },
  { latin: 'Antilope cervicapra', names: ['antilope cervicapre'], photo: 'antilope-cervicapra' },
  { latin: 'Astrochelys radiata', names: ['tortue radiée'], photo: 'astrochelys-radiata' },
  { latin: 'Blattella germanica', names: ['blatte domestique'], photo: 'blattella-germanica' },
  { latin: 'Boiga irregularis', names: ['boiga brune'], photo: 'boiga-irregularis' },
  { latin: 'Bos taurus', names: ['vache miniature'], photo: 'bos-taurus' },
  { latin: 'Buceros rhinoceros', names: ['calao'], photo: 'buceros-rhinoceros' },
  { latin: 'Buthus occitanus', names: ['scorpion languedocien'], photo: 'buthus-occitanus' },
  { latin: 'Caiman crocodilus', names: ['caïman à lunettes'], photo: 'caiman-crocodilus' },
  { latin: 'Capra aegagrus hircus', names: ['chèvre naine'], photo: 'capra-aegagrus-hircus' },
  { latin: 'Centrochelys sulcata', names: ['tortue sulcata'], photo: 'centrochelys-sulcata' },
  { latin: 'Chelodina longicollis', names: ['tortue à cou serpent'], photo: 'chelodina-longicollis' },
  { latin: 'Chelonoidis nigra', names: ['tortue géante des galapagos'], photo: 'chelonoidis-nigra' },
  { latin: 'Chrysolophus amherstiae', names: ['faisan de lady amherst'], photo: 'chrysolophus-amherstiae' },
  { latin: 'Columba livia domestica', names: ['pigeon domestique'], photo: 'columba-livia-domestica' },
  { latin: 'Coronella girondica', names: ['coronelle girondine'], photo: 'coronella-girondica' },
  { latin: 'Corvus corax', names: ['corbeau familier'], photo: 'corvus-corax' },
  { latin: 'Cryptoblepharus virgatus', names: ['scinque à cou rouge'], photo: 'cryptoblepharus-virgatus' },
  { latin: 'Cryptoprocta ferox', names: ['fossa'], photo: 'cryptoprocta-ferox' },
  { latin: 'Cyriopagopus lividus', names: ['tarentule de cobalt'], photo: 'cyriopagopus-lividus' },
  { latin: 'Emys orbicularis', names: ['tortue palustre'], photo: 'emys-orbicularis' },
  { latin: 'Epicrates cenchria', names: ['boa arc-en-ciel'], photo: 'epicrates-cenchria' },
  { latin: 'Eryx johnii', names: ['serpent des sables'], photo: 'eryx-johnii' },
  { latin: 'Eumeces schneideri', names: ['scinque de schneider'], photo: 'eumeces-schneideri' },
  { latin: 'Euscorpius italicus', names: ['scorpion à griffes fines'], photo: 'euscorpius-italicus' },
  { latin: 'Felis chaus', names: ['chaus'], photo: 'felis-chaus' },
  { latin: 'Galago senegalensis', names: ['galago'], photo: 'galago-senegalensis' },
  { latin: 'Geochelone elegans', names: ['tortue étoilée'], photo: 'geochelone-elegans' },
  { latin: 'Graptemys geographica', names: ['tortue map'], photo: 'graptemys-geographica' },
  { latin: 'Hynobius formosanus', names: ['salamandre de taiwan'], photo: 'hynobius-formosanus' },
  { latin: 'Lampropeltis californiae', names: ['serpent roi de californie'], photo: 'lampropeltis-californiae' },
  { latin: 'Leiothrix lutea', names: ['rossignol du japon'], photo: 'leiothrix-lutea' },
  { latin: 'Leopardus geoffroyi', names: ['chat de geoffroy'], photo: 'leopardus-geoffroyi' },
  { latin: 'Lonchura punctulata', names: ['capucin damier'], photo: 'lonchura-punctulata' },
  { latin: 'Lonchura striata domestica', names: ['moineau du japon'], photo: 'lonchura-striata-domestica' },
  { latin: 'Malayopython reticulatus', names: ['python réticulé'], photo: 'malayopython-reticulatus' },
  { latin: 'Meleagris gallopavo', names: ['dinde domestique'], photo: 'meleagris-gallopavo' },
  { latin: 'Morelia spilota', names: ['python tapis'], photo: 'morelia-spilota' },
  { latin: 'Morelia viridis', names: ['python vert'], photo: 'morelia-viridis' },
  { latin: 'Mus musculus', names: ['souris grise'], photo: 'mus-musculus' },
  { latin: 'Myiopsitta monachus', names: ['conure veuve'], photo: 'myiopsitta-monachus' },
  { latin: 'Neophema elegans', names: ['perruche élégante'], photo: 'neophema-elegans' },
  { latin: 'Opheodrys aestivus', names: ['couleuvre verte'], photo: 'opheodrys-aestivus' },
  { latin: 'Osteolaemus tetraspis', names: ['crocodile nain'], photo: 'osteolaemus-tetraspis' },
  { latin: 'Panaque nigrolineatus', names: ['pleco royal'], photo: 'panaque-nigrolineatus' },
  { latin: 'Pantherophis emoryi', names: ['pantherophis emoryi'], photo: 'pantherophis-emoryi' },
  { latin: 'Pantherophis obsoletus', names: ['couleuvre ratière'], photo: 'pantherophis-obsoletus' },
  { latin: 'Podarcis muralis', names: ['lézard des murailles'], photo: 'podarcis-muralis' },
  { latin: 'Poicephalus meyeri', names: ['perroquet de meyer'], photo: 'poicephalus-meyeri' },
  { latin: 'Prionailurus viverrinus', names: ['chat pêcheur'], photo: 'prionailurus-viverrinus' },
  { latin: 'Psittacula cyanocephala', names: ['perroquet à tête de prune'], photo: 'psittacula-cyanocephala' },
  { latin: 'Python bivittatus', names: ['python molure'], photo: 'python-bivittatus' },
  { latin: 'Python sebae', names: ['python de seba'], photo: 'python-sebae' },
  { latin: 'Rhacodactylus leachianus', names: ['gecko géant de nouvelle-calédonie'], photo: 'rhacodactylus-leachianus' },
  { latin: 'Rhacophorus maximus', names: ['grenouille arboricole géante'], photo: 'rhacophorus-maximus' },
  { latin: 'Salvator rufescens', names: ['téju rouge'], photo: 'salvator-rufescens' },
  { latin: 'Sternotherus odoratus', names: ['tortue musquée'], photo: 'sternotherus-odoratus' },
  { latin: 'Stigmochelys pardalis', names: ['tortue léopard'], photo: 'stigmochelys-pardalis' },
  { latin: 'Streptopelia risoria', names: ['tourterelle domestique'], photo: 'streptopelia-risoria' },
  { latin: 'Struthio camelus', names: ['autruche'], photo: 'struthio-camelus' },
  { latin: 'Sus scrofa domesticus', names: ['cochon nain'], photo: 'sus-scrofa-domesticus' },
  { latin: 'Tamias sibiricus', names: ['écureuil de corée'], photo: 'tamias-sibiricus' },
  { latin: 'Tarsius syrichta', names: ['tarsier'], photo: 'tarsius-syrichta' },
  { latin: 'Telmatobius culeus', names: ['grenouille du lac titicaca'], photo: 'telmatobius-culeus' },
  { latin: 'Tiliqua scincoides', names: ['scinque à langue bleue'], photo: 'tiliqua-scincoides' },
  { latin: 'Trichopodus leerii', names: ['gourami perlé'], photo: 'trichopodus-leerii' },
  { latin: 'Triturus marmoratus', names: ['triton marbré'], photo: 'triturus-marmoratus' },
  { latin: 'Varanus gilleni', names: ['varan de gillen'], photo: 'varanus-gilleni' },
  { latin: 'Varanus niloticus', names: ['varan du nil'], photo: 'varanus-niloticus' },
  { latin: 'Varanus salvator', names: ['varan d\'eau'], photo: 'varanus-salvator' },
];

const key = (value: string) => value.trim().toLocaleLowerCase('fr').normalize('NFC');

/**
 * Taxons qui ont aussi des races au catalogue : la photo n'y vaut que pour l'animal que son nom
 * désigne. Ailleurs, le nom latin suffit : un nom français corrigé ne fait pas perdre la photo.
 */
const TAXA_WITH_BREEDS: ReadonlySet<string> = new Set([
  'anser anser domesticus',
  'bos taurus',
  'canis familiaris',
  'canis lupus familiaris',
  'capra aegagrus hircus',
  'carassius auratus',
  'cavia porcellus',
  'columba livia domestica',
  'equus asinus',
  'equus caballus',
  'felis catus',
  'gallus gallus domesticus',
  'meleagris gallopavo',
  'oryctolagus cuniculus',
  'ovis aries',
  'sus scrofa domesticus',
]);

/** Photo d'archive locale avec crédit déjà vérifié, seulement pour l'identité éditoriale reconnue. */
export function curatedSpeciesPhoto(latin: string, commonNameFr?: string): SpeciesPhoto | null {
  const taxon = key(latin);
  const candidates = [...TAXA, ...REMOTE_TAXA].filter((entry) => key(entry.latin) === taxon);
  const entry =
    candidates.find((candidate) => commonNameFr && candidate.names.includes(key(commonNameFr))) ??
    candidates.find((candidate) => !TAXA_WITH_BREEDS.has(taxon) || (!commonNameFr && 'nameMayBeMissing' in candidate));
  if (!entry) return null;

  const { credit, ...sources } = photoSources(entry.photo);
  return {
    ...sources,
    author: credit.author,
    license: { label: credit.license, url: credit.licenseUrl ?? 'https://commons.wikimedia.org/wiki/Commons:Licensing' },
    sourceUrl: credit.sourceUrl,
  };
}

/** `/images/animals/boa-constrictor-800.webp` → `boa-constrictor`. */
const photoSlug = (base: string) => base.slice(base.lastIndexOf('/') + 1).replace(/-\d+\.\w+$/, '');

/** `next/og` écrit l'hébreu et l'arabe de gauche à droite : l'auteur serait mal crédité. */
const RIGHT_TO_LEFT = /[\u0590-\u08FF]/;

/** Taxons dont la fiche a une image de partage composée (src/app/og/especes), un par photo. */
export function speciesShareTaxa(): { slug: string; latin: string; photo: PhotoKey }[] {
  const bySlug = new Map<string, { slug: string; latin: string; photo: PhotoKey }>();
  for (const { latin, photo } of [...TAXA, ...REMOTE_TAXA]) {
    if (RIGHT_TO_LEFT.test(PHOTOS[photo].credit.author)) continue;
    const slug = photoSlug(PHOTOS[photo].base);
    if (!bySlug.has(slug)) bySlug.set(slug, { slug, latin, photo });
  }
  return [...bySlug.values()];
}

/** Image de partage d'une fiche ; `null` sans photo utilisable (l'image par défaut du site la remplace). */
export function speciesShareImagePath(latin: string, commonNameFr?: string): string | null {
  const photo = curatedSpeciesPhoto(latin, commonNameFr);
  const slug = photo ? photoSlug(photo.src) : null;
  return speciesShareTaxa().some((taxon) => taxon.slug === slug) ? `/og/especes/${slug}.jpg` : null;
}
