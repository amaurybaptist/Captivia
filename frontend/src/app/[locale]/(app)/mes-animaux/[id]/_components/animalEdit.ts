// Modification d'un animal : corps du PATCH et parents proposés (logique pure, testée).
import type { Animal, AnimalParent, IdentificationType } from '@/lib/api';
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

/**
 * Parents proposés : animaux de la même espèce, de sexe compatible (inconnu accepté), qui ne
 * descendent pas de l'animal et ne sont pas nés après lui. Le parent actuel est toujours conservé
 * dans la liste. Avant chargement (`null`), seul le parent actuel.
 */
export function parentCandidates(
  animal: Animal,
  candidates: Animal[] | null,
  role: 'father' | 'mother',
  { speciesId, birthDate }: Pick<AnimalEditValues, 'speciesId' | 'birthDate'> = animalEditValues(animal),
): Array<Pick<AnimalParent, 'id' | 'name'>> {
  const currentId = role === 'father' ? animal.fatherId : animal.motherId;
  const current = role === 'father' ? animal.father : animal.mother;
  const excludedSex = role === 'father' ? 'female' : 'male';
  const excluded = descent(animal.id, candidates ?? []);
  const bornAfter = (parent: Animal) => {
    const born = dayKey(parent.birthDate);
    return !!born && !!birthDate && born > birthDate;
  };
  const list: Array<Pick<AnimalParent, 'id' | 'name'>> = (candidates ?? []).filter(
    (a) => a.id === currentId || (!excluded.has(a.id) && a.speciesId === speciesId && a.sex !== excludedSex && !bornAfter(a)),
  );
  if (currentId && !list.some((a) => a.id === currentId) && current) list.unshift(current);
  return list;
}
