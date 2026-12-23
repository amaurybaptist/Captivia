/**
 * Fichier d'un carnet exporté par Captivia, avant son envoi à `POST /users/me/animals/import`.
 * L'API vérifie chaque entrée ; ici, on écarte ce qui n'est pas un carnet et on allège l'envoi.
 */

/** Au-delà, ce n'est pas un carnet : le lire figerait un téléphone. */
export const MAX_CARNET_FILE_BYTES = 40 * 1024 * 1024;
/** Limite d'un envoi à l'API (`JSON_BODY_LIMIT`, 3 Mo), avec une marge. */
export const MAX_CARNET_BODY_BYTES = 2.9 * 1024 * 1024;

export class CarnetFileError extends Error {
  constructor(readonly reason: 'format' | 'tooLarge') {
    super(reason);
    this.name = 'CarnetFileError';
  }
}

export interface CarnetFile {
  /** Contenu à envoyer. */
  carnet: Record<string, unknown>;
  /** Le fichier cite une photo qu'il ne contient pas, ou qui dépasserait la taille d'un envoi. */
  photoLeftOut: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const weight = (value: unknown) => new Blob([JSON.stringify(value)]).size;

/** Lit et allège le fichier choisi ; `CarnetFileError` si ce n'est pas un carnet. */
export async function readCarnetFile(file: Blob): Promise<CarnetFile> {
  if (file.size > MAX_CARNET_FILE_BYTES) throw new CarnetFileError('tooLarge');
  let data: unknown;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new CarnetFileError('format');
  }
  if (!isRecord(data) || !isRecord(data.animal) || !isRecord(data.sections)) throw new CarnetFileError('format');

  const { photos, ...animal } = data.animal;
  // Ces deux listes répètent des rubriques.
  delete animal.routines;
  delete animal.history;
  const listed = Array.isArray(photos) ? photos : [];
  const embedded = listed.find((photo) => typeof photo === 'string' && photo.startsWith('data:image/'));
  const base = { format: data.format, version: data.version, sections: data.sections };
  const withPhoto = { ...base, animal: { ...animal, photos: embedded ? [embedded] : [] } };
  if (weight(withPhoto) <= MAX_CARNET_BODY_BYTES) return { carnet: withPhoto, photoLeftOut: listed.length > 0 && !embedded };
  const withoutPhoto = { ...base, animal: { ...animal, photos: [] } };
  if (weight(withoutPhoto) > MAX_CARNET_BODY_BYTES) throw new CarnetFileError('tooLarge');
  return { carnet: withoutPhoto, photoLeftOut: true };
}
