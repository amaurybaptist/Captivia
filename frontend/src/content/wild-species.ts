/**
 * Animaux sauvages du catalogue qui ne sont pas des animaux de compagnie : leur fiche les décrit
 * dans la nature, sans conseil d'élevage ni invitation à en ajouter un. Choix éditorial (grands
 * prédateurs, primates, espèces menacées, faune sauvage d'Europe, animaux dangereux) : il ne dit
 * rien du droit de les détenir, traité dans la section « Législation ».
 */
const WILD_TAXA: ReadonlySet<string> = new Set(
  [
    // Mammifères
    'Antilope cervicapra', 'Aonyx cinereus', 'Arctictis binturong', 'Callithrix jacchus', 'Caracal caracal', 'Cervus nippon',
    'Cryptoprocta ferox', 'Cuniculus paca', 'Dasyprocta leporina', 'Felis chaus', 'Galago senegalensis', 'Genetta genetta',
    'Herpestes ichneumon', 'Hystrix cristata', 'Lagidium viscacia', 'Lemur catta', 'Leopardus geoffroyi', 'Leopardus pardalis',
    'Leptailurus serval', 'Lutra lutra', 'Manis pentadactyla', 'Mus musculus', 'Nasua nasua', 'Neovison vison', 'Orycteropus afer',
    'Ovibos moschatus', 'Potos flavus', 'Prionailurus viverrinus', 'Procyon lotor', 'Pteromys volans', 'Saguinus oedipus',
    'Sciurus carolinensis', 'Sciurus vulgaris', 'Suricata suricatta', 'Tarsius syrichta',
    // Oiseaux
    'Bubo bubo', 'Buceros rhinoceros', 'Corvus corax',
    // Reptiles
    'Alligator mississippiensis', 'Anguis fragilis', 'Boiga irregularis', 'Brachylophus vitiensis', 'Caiman crocodilus',
    'Casarea dussumieri', 'Chelonoidis nigra', 'Coronella girondica', 'Cryptoblepharus virgatus', 'Emys orbicularis',
    'Iguana delicatissima', 'Osteolaemus tetraspis', 'Podarcis muralis', 'Varanus komodoensis',
    // Amphibiens
    'Andrias japonicus', 'Bufo bufo', 'Hyalinobatrachium valerioi', 'Hynobius formosanus', 'Lithobates catesbeianus', 'Telmatobius culeus',
    'Triturus cristatus',
    // Invertébrés
    'Androctonus australis', 'Blattella germanica', 'Buthus occitanus',
  ].map((name) => name.toLowerCase()),
);

export const isWildSpecies = (latin: string | null | undefined) => WILD_TAXA.has((latin ?? '').trim().toLowerCase());

export const WILD_SPECIES: readonly string[] = [...WILD_TAXA];
