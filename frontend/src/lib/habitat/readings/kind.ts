/** Type d'habitat choisi pour un animal dont l'espèce ne l'établit pas ; gardé sur l'appareil. */
import { isHabitatKind, type HabitatKind, type HabitatProfile } from './metrics';

const key = (animalId: string) => `captivia.habitat-kind.${animalId}`;

export function storedKind(animalId: string): HabitatKind | null {
  try {
    const value = localStorage.getItem(key(animalId));
    return isHabitatKind(value) ? value : null;
  } catch {
    return null;
  }
}

export function storeKind(animalId: string, kind: HabitatKind): void {
  try {
    localStorage.setItem(key(animalId), kind);
  } catch {
    // stockage refusé : le choix vaut pour cette visite
  }
}

/** Le type établi par l'espèce l'emporte toujours sur le choix gardé. */
export const kindOf = (profile: HabitatProfile, choice: HabitatKind | null): HabitatKind => (profile.certain ? profile.kind : (choice ?? profile.kind));
