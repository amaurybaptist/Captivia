// Modification d'un animal : corps du PATCH et parents proposés (logique pure, testée).
import type { Animal, AnimalParent, AnimalSpeciesNames, IdentificationType } from '@/lib/api';
import { dayKey } from '@/lib/dates';

/** Valeurs du formulaire « Modifier l'animal » (chaînes brutes des champs). */
export interface AnimalEditValues {
  name: string;
  speciesId: number;
  birthDate: string;
  sex: string;
  /** '' : non renseigné. */
  sterilized: '' | 'yes' | 'no';
  identificationType: IdentificationType;
  identificationNumber: string;
  allergies: string;
  distinctiveMarks: string;
  notes: string;
  photoUrl: string;
  fatherId: string;
  motherId: string;
  groupName: string;
}

export const IDENTIFICATION_TYPES: IdentificationType[] = ['microchip', 'tattoo', 'ring', 'other'];

export function animalEditValues(animal: Animal): AnimalEditValues {
  return {
    name: animal.name,
    speciesId: animal.speciesId,
    birthDate: dayKey(animal.birthDate) ?? '',
    sex: animal.sex ?? '',
    sterilized: animal.sterilized == null ? '' : animal.sterilized ? 'yes' : 'no',
    identificationType: animal.identificationType ?? 'microchip',
    identificationNumber: animal.identificationNumber ?? '',
    allergies: animal.allergies ?? '',
    distinctiveMarks: animal.distinctiveMarks ?? '',
    notes: animal.notes ?? '',
    photoUrl: animal.photos?.[0] ?? '',
    fatherId: animal.fatherId ?? '',
    motherId: animal.motherId ?? '',
    groupName: animal.groupName ?? '',
  };
}

/**
 * Corps du PATCH : un champ facultatif vidé est envoyé à `null` (effacé), jamais `undefined`
 * (ignoré par l'API) ; père et mère ne sont envoyés que s'ils ont changé, pour qu'un lien
 * devenu incohérent (sexe modifié depuis) ne bloque pas l'enregistrement du reste.
 */
export function buildAnimalUpdate(animal: Animal, values: AnimalEditValues): Record<string, unknown> {
  const photo = values.photoUrl.trim();
  const identification = values.identificationNumber.trim();
  const body: Record<string, unknown> = {
    name: values.name.trim(),
    birthDate: values.birthDate || null,
    sterilized: values.sterilized === '' ? null : values.sterilized === 'yes',
    // Le type n'a de sens qu'avec un numéro.
    identificationNumber: identification || null,
    identificationType: identification ? values.identificationType : null,
    allergies: values.allergies.trim() || null,
    distinctiveMarks: values.distinctiveMarks.trim() || null,
    notes: values.notes.trim() || null,
    photos: photo ? [photo] : [],
    groupName: values.groupName.trim() || null,
  };
  if (values.sex) body.sex = values.sex;
  if (values.speciesId !== animal.speciesId) body.speciesId = values.speciesId;
  if (values.fatherId !== (animal.fatherId ?? '')) body.fatherId = values.fatherId || null;
  if (values.motherId !== (animal.motherId ?? '')) body.motherId = values.motherId || null;
  return body;
}

/** L'animal et tous ceux qui en descendent, parmi les animaux du compte. */
function descent(animalId: string, animals: Animal[]): Set<string> {
  const found = new Set([animalId]);
  for (let grown = true; grown; ) {
    grown = false;
    for (const { id, fatherId, motherId } of animals) {
      if (found.has(id) || !((fatherId && found.has(fatherId)) || (motherId && found.has(motherId)))) continue;
      found.add(id);
      grown = true;
    }
  }
  return found;
}

/** Groupe d'espèces qui se croisent couramment : le genre, et les canards, dont les races n'ont pas de nom latin. */
function kinship(species: AnimalSpeciesNames | null | undefined): string | null {
  const genus = species?.scientificName.trim().split(/\s+/)[0]?.toLowerCase();
  if (!genus) return null;
  return species?.subcategory === 'Anatiné' || ['canard', 'anas', 'cairina'].includes(genus) ? 'canard' : genus;
}

export interface ParentCandidate extends Pick<AnimalParent, 'id' | 'name'> {
  /** Espèce ou race voisine : proposée à part, avec son nom. */
  relatedSpecies?: AnimalSpeciesNames;
}

/**
 * Parents proposés : animaux de la même espèce, puis d'espèces et de races proches (un caniche et un
 * labrador ont chacun leur fiche), de sexe compatible (inconnu accepté), qui ne descendent pas de
 * l'animal, ne sont pas nés après lui et ne tiennent pas déjà l'autre rôle. Le parent actuel est
 * toujours conservé dans la liste. Avant chargement (`null`), seul le parent actuel.
 */
export function parentCandidates(
  animal: Animal,
  candidates: Animal[] | null,
  role: 'father' | 'mother',
  values: Pick<AnimalEditValues, 'speciesId' | 'birthDate'> & Partial<Pick<AnimalEditValues, 'fatherId' | 'motherId'>> = animalEditValues(animal),
  /** Nom scientifique de l'espèce choisie en correction, absente de la liste. */
  pickedScientificName?: string,
): ParentCandidate[] {
  const { speciesId, birthDate } = values;
  const all = candidates ?? [];
  const currentId = role === 'father' ? animal.fatherId : animal.motherId;
  const current = role === 'father' ? animal.father : animal.mother;
  const otherId = role === 'father' ? values.motherId : values.fatherId;
  const excludedSex = role === 'father' ? 'female' : 'male';
  const excluded = descent(animal.id, all);
  const ownKin = kinship(pickedScientificName ? { scientificName: pickedScientificName } : all.find((a) => a.speciesId === speciesId)?.speciesProfile);
  const bornAfter = (parent: Animal) => {
    const born = dayKey(parent.birthDate);
    return !!born && !!birthDate && born > birthDate;
  };
  const same: ParentCandidate[] = [];
  const related: ParentCandidate[] = [];
  for (const candidate of all) {
    const { id, name, speciesProfile } = candidate;
    const kept = id === currentId;
    if (!kept && (excluded.has(id) || id === otherId || candidate.sex === excludedSex || bornAfter(candidate))) continue;
    if (candidate.speciesId === speciesId) same.push({ id, name });
    else if (speciesProfile && (kept || (ownKin && kinship(speciesProfile) === ownKin))) related.push({ id, name, relatedSpecies: speciesProfile });
    else if (kept) same.push({ id, name });
  }
  if (currentId && current && !all.some((a) => a.id === currentId)) same.unshift({ id: current.id, name: current.name });
  return [...same, ...related];
}
