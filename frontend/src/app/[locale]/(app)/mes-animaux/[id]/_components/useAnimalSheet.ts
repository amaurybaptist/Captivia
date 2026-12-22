import { useCallback, useEffect, useState } from 'react';
import { api, type Animal } from '@/lib/api';
import type { SpeciesSheet } from '@/lib/today';
import type {
  Routine,
  Species,
  SpeciesEquipmentData,
  SpeciesFoodProduct,
  SpeciesHealthData,
  SpeciesLegislationData,
} from './types';
import { useRecords } from './useRecords';

export interface SpeciesInfo {
  status: 'loading' | 'ready' | 'error';
  species: (Species & SpeciesSheet) | null;
  health: SpeciesHealthData | null;
  legislation: SpeciesLegislationData | null;
  equipment: SpeciesEquipmentData | null;
  food: SpeciesFoodProduct[];
}

const NO_SPECIES: SpeciesInfo = { status: 'loading', species: null, health: null, legislation: null, equipment: null, food: [] };

/** Repères de l'espèce : sources externes, parfois lentes, qui ne retiennent jamais le carnet. */
function useSpeciesInfo(speciesId: number | null, locale: string | null) {
  const [state, setState] = useState<{ owner: string | null; info: SpeciesInfo }>({ owner: null, info: NO_SPECIES });
  const [attempt, setAttempt] = useState(0);
  const owner = speciesId === null || !locale ? null : `${speciesId}:${locale}:${attempt}`;

  useEffect(() => {
    if (speciesId === null || !locale || !owner) return;
    let cancelled = false;
    const merge = (patch: Partial<SpeciesInfo>) => {
      if (cancelled) return;
      setState((previous) => ({ owner, info: { ...(previous.owner === owner ? previous.info : NO_SPECIES), ...patch } }));
    };
    const optional = async (label: string, run: () => Promise<Partial<SpeciesInfo>>) => {
      try {
        merge(await run());
      } catch (err) {
        if (!cancelled) console.error(`Error loading species ${label}:`, err);
      }
    };

    void (async () => {
      try {
        const species = (await api.getSpecies(String(speciesId))) as Species & SpeciesSheet;
        merge({ species, status: 'ready' });
        const name = species.canonicalName || species.scientificName;
        if (cancelled || !name) return;
        await optional('food', async () => {
          const food = (await api.getFoodBySpecies(name)) as { products?: SpeciesFoodProduct[] };
          return { food: food.products ?? [] };
        });
      } catch (err) {
        if (cancelled) return;
        console.error('Error loading species:', err);
        merge({ status: 'error' });
      }
    })();
    void optional('health', async () => ({ health: (await api.getSpeciesHealth(String(speciesId), undefined, locale)) as SpeciesHealthData }));
    void optional('legislation', async () => ({ legislation: (await api.getSpeciesLegislation(String(speciesId))) as SpeciesLegislationData }));
    void optional('equipment', async () => ({ equipment: (await api.getRecommendedEquipment(speciesId)) as SpeciesEquipmentData }));

    return () => {
      cancelled = true;
    };
  }, [speciesId, locale, owner]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...(state.owner === owner ? state.info : NO_SPECIES), retry };
}

// Références stables : `useRecords` relance sa lecture quand la fonction change.
const loadAnimal = async (animalId: string, token: string) => [(await api.getAnimal(animalId, token)) as Animal];
const loadRoutines = async (animalId: string, token: string) => (await api.getAnimalRoutines(animalId, token)) as Routine[];
const loadMedications = (animalId: string, token: string) => api.getMedications(animalId, token);
const loadAppointments = (animalId: string, token: string) => api.getVetAppointments(animalId, token);
const loadHealthRecords = (animalId: string, token: string) => api.getAnimalHealthRecords(animalId, token);
const loadMeasurements = (animalId: string, token: string) => api.getMeasurements(animalId, token);
const loadVaccinations = (animalId: string, token: string) => api.getVaccinations(animalId, token);
const loadOffspring = (animalId: string, token: string) => api.getOffspring(animalId, token);
const loadBreeding = (animalId: string, token: string) => api.getBreedingRecords(animalId, token);

/**
 * Toutes les données de la fiche, demandées en parallèle : l'animal et chacune de ses rubriques dès
 * que l'identifiant est connu, l'espèce dès que l'animal est lu. La reproduction est réservée à
 * l'abonnement : sans lui, l'API n'est pas appelée (elle répondrait 403).
 */
export function useAnimalSheet(
  animalId: string | null,
  locale: string | null,
  { userId, token, premium }: { userId: string | null; token: string | null; premium: boolean },
) {
  const record = useRecords(loadAnimal, animalId, userId, token);
  const animal = record.items[0] ?? null;
  return {
    animal,
    status: record.status,
    reloadAnimal: record.reload,
    species: useSpeciesInfo(animal?.speciesId ?? null, locale),
    routines: useRecords(loadRoutines, animalId, userId, token),
    medications: useRecords(loadMedications, animalId, userId, token),
    appointments: useRecords(loadAppointments, animalId, userId, token),
    healthRecords: useRecords(loadHealthRecords, animalId, userId, token),
    measurements: useRecords(loadMeasurements, animalId, userId, token),
    vaccinations: useRecords(loadVaccinations, animalId, userId, token),
    offspring: useRecords(loadOffspring, animalId, userId, token),
    breeding: useRecords(premium ? loadBreeding : null, animalId, userId, token),
  };
}

export type AnimalSheet = ReturnType<typeof useAnimalSheet>;
