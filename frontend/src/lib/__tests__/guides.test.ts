import { guideCategoryForSpecies, guideChoicesForSpecies, guidePath, GUIDE_CATEGORIES, isGuideCategory } from '../guides';

describe('guidePath', () => {
  it('builds the catalogue path or encodes a species id as a query value', () => {
    expect(guidePath()).toBe('/guides');
    expect(guidePath(2435099)).toBe('/guides?species=2435099');
    expect(guidePath('id avec espace')).toBe('/guides?species=id%20avec%20espace');
  });
});

describe('guideCategoryForSpecies', () => {
  it.each([
    [{ canonicalName: 'Chien', scientificName: 'Canis lupus familiaris', class: 'Mammalia' }, 'dogs'],
    [{ canonicalName: 'Chat domestique', scientificName: 'Felis catus', class: 'Mammalia' }, 'cats'],
    [{ canonicalName: 'Lapin', scientificName: 'Oryctolagus cuniculus', class: 'Mammalia' }, 'rabbits'],
    [{ canonicalName: 'Hamster doré', scientificName: 'Mesocricetus auratus', class: 'Mammalia' }, 'rodents'],
  ] as const)('uses the scientific identity when canonicalName is French: %j → %s', (species, category) => {
    expect(guideCategoryForSpecies(species)).toBe(category);
  });

  it.each([
    ['Mammalia', 'mammals'],
    ['Aves', 'birds'],
    ['Reptilia', 'reptiles'],
    ['Amphibia', 'amphibians'],
    ['Insecta', 'insects'],
    ['Arachnida', 'arachnids'],
  ] as const)('maps class %s to %s', (speciesClass, category) => {
    expect(guideCategoryForSpecies({ class: speciesClass, scientificName: 'Unknown species' })).toBe(category);
  });

  // GBIF range les reptiles dans quatre classes : un gecko ou une tortue ouvrait « Choisissez la catégorie ».
  it.each(['Squamata', 'Testudines', 'Crocodylia', 'Sphenodontia'])('reconnaît la classe GBIF %s comme reptile', (speciesClass) => {
    expect(guideCategoryForSpecies({ class: speciesClass, scientificName: 'Unknown species' })).toBe('reptiles');
  });

  it('fait passer la catégorie relue de la fiche avant la classe GBIF', () => {
    expect(guideCategoryForSpecies({ scientificName: 'Coenobita clypeatus', class: 'Malacostraca', profile: { category: 'insecte' } })).toBe('insects');
    expect(guideCategoryForSpecies({ scientificName: 'Lissachatina fulica', class: 'Gastropoda', profile: { category: 'insecte' } })).toBe('insects');
  });

  it('range les crevettes d’eau douce en aquarium, même classées « insecte »', () => {
    expect(guideCategoryForSpecies({ scientificName: 'Neocaridina davidi', class: 'Malacostraca', profile: { category: 'insecte' } })).toBe('freshwater');
  });

  it('laisse choisir le milieu quand la taxonomie ne le dit pas', () => {
    expect(guideChoicesForSpecies({ class: 'Actinopterygii' })).toEqual(['freshwater', 'marine']);
    expect(guideChoicesForSpecies({ profile: { category: 'poisson' } })).toEqual(['freshwater', 'marine']);
    expect(guideCategoryForSpecies({ class: 'Malacostraca', scientificName: 'Lysmata amboinensis' })).toBeNull();
    expect(guideChoicesForSpecies({ class: 'Malacostraca' })).toEqual(['freshwater', 'marine', 'insects']);
    expect(guideChoicesForSpecies({ class: 'Polychaeta' })).toHaveLength(GUIDE_CATEGORIES.length);
  });

  it('suit la catégorie de la fiche quand GBIF range l’espèce dans une classe moins connue', () => {
    expect(guideCategoryForSpecies({ class: 'Squamata', scientificName: 'Eublepharis macularius', profile: { category: 'reptile' } })).toBe('reptiles');
    expect(guideCategoryForSpecies({ class: 'Mammalia', scientificName: 'Meriones unguiculatus', profile: { category: 'mammifère' } })).toBe('rodents');
  });

  it('does not guess freshwater or marine from a fish class', () => {
    expect(guideCategoryForSpecies({ class: 'Actinopterygii', scientificName: 'Danio rerio' })).toBeNull();
  });

  it('recognizes every declared category and rejects unknown query values', () => {
    for (const category of GUIDE_CATEGORIES) expect(isGuideCategory(category.id)).toBe(true);
    expect(isGuideCategory('unknown')).toBe(false);
    expect(isGuideCategory(null)).toBe(false);
  });
});
