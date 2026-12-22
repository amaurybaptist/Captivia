'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { dangerGroupOf, type DangerGroup, type DangerSpecies } from '@/lib/dangers/groups';

export interface MyDangerAnimal {
  id: string;
  name: string;
  group: DangerGroup;
}

export interface MyDangerAnimals {
  list: MyDangerAnimal[];
  /** Faux quand l'espèce d'un animal n'a pas pu être lue : ceux qui restent ne passent pas pour tous les animaux du compte. */
  complete: boolean;
}

/** Animaux de la personne et leur groupe. Sans compte ou sans réseau : liste vide, la page reste entière. */
export function useMyDangerAnimals(): MyDangerAnimals {
  const { token, user } = useAuth();
  // Par compte, pas par jeton : renouveler le jeton ne vide pas la liste.
  const account = token ? (user?.id ?? token) : null;
  const [animals, setAnimals] = useState<{ account: string; mine: MyDangerAnimals } | null>(null);
  useEffect(() => {
    if (!token || !account) return;
    let cancelled = false;
    (async () => {
      const mine = await api.getMyAnimals(token);
      const ids = [...new Set(mine.map((animal) => animal.speciesId))];
      const groups = new Map(await Promise.all(ids.map(async (id) => [id, dangerGroupOf((await api.getSpecies(String(id)).catch(() => null)) as DangerSpecies | null)] as const)));
      if (cancelled) return;
      const list = mine.flatMap((animal) => {
        const group = groups.get(animal.speciesId);
        return group ? [{ id: animal.id, name: animal.name, group }] : [];
      });
      setAnimals({ account, mine: { list, complete: list.length === mine.length } });
    })().catch(() => {
      if (!cancelled) setAnimals((known) => (known?.account === account ? known : { account, mine: EMPTY }));
    });
    return () => {
      cancelled = true;
    };
  }, [token, account]);
  if (!account) return EMPTY;
  return animals?.account === account ? animals.mine : LOADING;
}

const EMPTY: MyDangerAnimals = { list: [], complete: true };
/** En attendant la liste, aucun ancien choix ne passe pour l'animal du compte. */
const LOADING: MyDangerAnimals = { list: [], complete: false };
