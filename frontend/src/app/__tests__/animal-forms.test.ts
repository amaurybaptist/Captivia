import type { Animal } from '@/lib/api';
import {
  isSuspiciousChange,
  optionalText,
  parseDecimal,
  parseIntervalHours,
  parseOffspringCount,
} from '@/app/[locale]/(app)/mes-animaux/[id]/_components/formValues';
import { animalEditValues, buildAnimalUpdate, parentCandidates } from '@/app/[locale]/(app)/mes-animaux/[id]/_components/animalEdit';

/** Formulaires de la fiche animal : valeurs envoyées à l'API, bornes des DTO. */
describe('valeurs des formulaires', () => {
  it('intervalle : saisie libre, validé de 1 à 24 à l’enregistrement', () => {
    expect(parseIntervalHours('')).toBeNull();
    expect(parseIntervalHours('6')).toBe(6);
    expect(parseIntervalHours('24')).toBe(24);
    expect(parseIntervalHours('0')).toBeNull();
    expect(parseIntervalHours('25')).toBeNull();
    expect(parseIntervalHours('1.5')).toBeNull();
  });

  it('décimal : virgule ou point (« 4,25 » ne devient jamais 425)', () => {
    expect(parseDecimal('4,25')).toBe(4.25);
    expect(parseDecimal('4.25')).toBe(4.25);
    expect(parseDecimal(' ')).toBeNull();
    expect(parseDecimal('abc')).toBeNaN();
    expect(parseDecimal('1,000.5')).toBeNaN();
    expect(parseDecimal('-2')).toBeNaN();
  });

  // L'ancienne borne (100) refusait une ponte de poisson ou d'amphibien, qui en compte des milliers.
  it('nombre d’œufs ou de petits : entier de 0 à 100 000', () => {
    expect(parseOffspringCount('0')).toBe(0);
    expect(parseOffspringCount('4200')).toBe(4200);
    expect(parseOffspringCount('100000')).toBe(100_000);
    expect(parseOffspringCount('100001')).toBeNull();
    expect(parseOffspringCount('')).toBeNull();
    expect(parseOffspringCount('2.5')).toBeNull();
  });

  it('champ facultatif vidé : null en modification, omis à la création', () => {
    expect(optionalText('  ', true)).toBeNull();
    expect(optionalText('', false)).toBeUndefined();
    expect(optionalText(' Dr Martin ', true)).toBe('Dr Martin');
  });

  it('pesée : écart d’un facteur 10 signalé', () => {
    expect(isSuspiciousChange(4.2, 42)).toBe(true);
    expect(isSuspiciousChange(4.2, 0.42)).toBe(true);
    expect(isSuspiciousChange(4.2, 4.5)).toBe(false);
    expect(isSuspiciousChange(undefined, 42)).toBe(false);
  });
});

describe('modification d’un animal', () => {
  const animal: Animal = {
    id: 'a1',
    name: 'Nala',
    speciesId: 10,
    birthDate: '2020-05-01',
    sex: 'female',
    notes: 'Calme',
    fatherId: 'p1',
    motherId: null,
    father: { id: 'p1', name: 'Rex' },
  };
  const values = { ...animalEditValues(animal), name: ' Nala ' };

  it('parents inchangés : non envoyés (un lien devenu incohérent ne bloque pas l’enregistrement)', () => {
    const body = buildAnimalUpdate(animal, values);
    expect(body).not.toHaveProperty('fatherId');
    expect(body).not.toHaveProperty('motherId');
    expect(body.name).toBe('Nala');
  });

  it('parent modifié ou retiré : envoyé (null pour retirer)', () => {
    expect(buildAnimalUpdate(animal, { ...values, fatherId: '' })).toMatchObject({ fatherId: null });
    expect(buildAnimalUpdate(animal, { ...values, motherId: 'm2' })).toMatchObject({ motherId: 'm2' });
  });

  it('date de naissance et notes vidées : null (effacées), jamais undefined', () => {
    const body = buildAnimalUpdate(animal, { ...values, birthDate: '', notes: '  ' });
    expect(body.birthDate).toBeNull();
    expect(body.notes).toBeNull();
    expect(body.groupName).toBeNull();
  });

  it('identité : le type n’accompagne qu’un numéro, « ne sais pas » efface la stérilisation (CARNET-19)', () => {
    expect(buildAnimalUpdate(animal, { ...values, identificationNumber: ' 250 ', identificationType: 'tattoo', sterilized: 'no', allergies: ' Pénicilline ' })).toMatchObject({
      identificationNumber: '250',
      identificationType: 'tattoo',
      sterilized: false,
      allergies: 'Pénicilline',
      distinctiveMarks: null,
    });
    expect(buildAnimalUpdate({ ...animal, sterilized: true }, values)).toMatchObject({ sterilized: null, identificationNumber: null, identificationType: null });
  });

  it('photo retirée : liste vide envoyée (CARNET-22)', () => {
    const withPhoto = { ...animal, photos: ['data:image/png;base64,xx'] };
    expect(buildAnimalUpdate(withPhoto, { ...animalEditValues(withPhoto), photoUrl: '' }).photos).toEqual([]);
  });

  it('espèce corrigée : envoyée seulement si elle change (CRIT-06)', () => {
    expect(buildAnimalUpdate(animal, values)).not.toHaveProperty('speciesId');
    expect(buildAnimalUpdate(animal, { ...values, speciesId: 2000000111 })).toHaveProperty('speciesId', 2000000111);
  });

  it('parents proposés : ni descendant, ni animal né après, ni espèce quittée (CRIT-10)', () => {
    const own = { ...animal, id: 'x', fatherId: null, motherId: null, father: null, mother: null, birthDate: '2020-05-01T00:00:00.000Z' };
    const others = [
      { ...own, id: 'daughter', name: 'Fille', sex: 'female', motherId: 'x', birthDate: null },
      { ...own, id: 'granddaughter', name: 'Petite-fille', sex: 'female', motherId: 'daughter', birthDate: null },
      { ...own, id: 'younger', name: 'Cadette', sex: 'female', birthDate: '2023-01-01T00:00:00.000Z' },
      { ...own, id: 'elder', name: 'Aînée', sex: 'female', birthDate: '2015-01-01T00:00:00.000Z' },
      { ...own, id: 'other', name: 'Autre espèce', sex: 'female', speciesId: 999, birthDate: null },
    ];
    expect(parentCandidates(own, others, 'mother').map((p) => p.id)).toEqual(['elder']);
    expect(parentCandidates(own, others, 'mother', { speciesId: 999, birthDate: '' }).map((p) => p.id)).toEqual(['other']);
  });

  it('parents proposés : même espèce, sexe compatible ; parent actuel conservé ; rien avant chargement', () => {
    const others: Animal[] = [
      { id: 'a1', name: 'Nala', speciesId: 10, sex: 'female' },
      { id: 'm1', name: 'Mia', speciesId: 10, sex: 'female' },
      { id: 'u1', name: 'Pilou', speciesId: 10, sex: 'unknown' },
      { id: 'd1', name: 'Rex le chien', speciesId: 99, sex: 'male' },
      { id: 'p2', name: 'Tom', speciesId: 10, sex: 'male' },
    ];
    expect(parentCandidates(animal, others, 'mother').map((a) => a.id)).toEqual(['m1', 'u1']);
    // Rex (p1) n'est pas dans la liste chargée : conservé en tête, à partir de `animal.father`.
    expect(parentCandidates(animal, others, 'father').map((a) => a.id)).toEqual(['p1', 'u1', 'p2']);
    expect(parentCandidates(animal, null, 'father').map((a) => a.id)).toEqual(['p1']);
    expect(parentCandidates(animal, null, 'mother')).toEqual([]);
  });

  it('races et espèces proches proposées ensuite, nommées ; les lointaines jamais', () => {
    const sheet = (scientificName: string, commonNameFr: string, subcategory?: string) => ({ scientificName, commonNameFr, subcategory });
    const puppy: Animal = { id: 'pup', name: 'Oslo', speciesId: 1, birthDate: '2026-05-01T00:00:00.000Z' };
    const animals: Animal[] = [
      { ...puppy, speciesProfile: sheet('Canis lupus familiaris', 'Beagle') },
      { id: 'lab', name: 'Iris', speciesId: 2, sex: 'female', speciesProfile: sheet('Canis familiaris', 'Labrador') },
      { id: 'same', name: 'Uma', speciesId: 1, sex: 'female', speciesProfile: sheet('Canis lupus familiaris', 'Beagle') },
      { id: 'cat', name: 'Mia', speciesId: 3, sex: 'female', speciesProfile: sheet('Felis catus', 'Chat domestique') },
    ];
    expect(parentCandidates(puppy, animals, 'mother').map((p) => [p.id, p.relatedSpecies?.commonNameFr])).toEqual([
      ['same', undefined],
      ['lab', 'Labrador'],
    ]);
    // Déjà choisie comme père (sexe inconnu) : plus proposée comme mère.
    const values = { ...animalEditValues(puppy), fatherId: 'same' };
    expect(parentCandidates(puppy, animals, 'mother', values).map((p) => p.id)).toEqual(['lab']);
    // Espèce corrigée dans le formulaire : les parents proposés suivent le nouveau choix.
    expect(parentCandidates(puppy, animals, 'mother', { speciesId: 77, birthDate: '' }, 'Felis silvestris').map((p) => p.id)).toEqual(['cat']);
    const duck: Animal = { id: 'duck', name: 'Colvert', speciesId: 5, speciesProfile: sheet('Anas platyrhynchos', 'Canard colvert') };
    const rouen: Animal = { id: 'rouen', name: 'Rosa', speciesId: 6, sex: 'female', speciesProfile: sheet('Canard de Rouen', 'Canard de Rouen', 'Anatiné') };
    expect(parentCandidates(duck, [duck, rouen, ...animals], 'mother').map((p) => p.id)).toEqual(['rouen']);
  });
});
