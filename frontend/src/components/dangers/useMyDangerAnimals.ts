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

/** Animaux de la personne et leur groupe. Sans compte ou sans réseau : liste vide, la page reste entière. */
export function useMyDangerAnimals(): MyDangerAnimal[] {
  const { token } = useAuth();
  const [animals, setAnimals] = useState<{ token: string; list: MyDangerAnimal[] } | null>(null);
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      const mine = await api.getMyAnimals(token);
      const ids = [...new Set(mine.map((animal) => animal.speciesId))].slice(0, 12);
      const groups = new Map(await Promise.all(ids.map(async (id) => [id, dangerGroupOf((await api.getSpecies(String(id)).catch(() => null)) as DangerSpecies | null)] as const)));
      if (cancelled) return;
      setAnimals({ token, list: mine.flatMap((animal) => { const group = groups.get(animal.speciesId); return group ? [{ id: animal.id, name: animal.name, group }] : []; }) });
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [token]);
  return token && animals?.token === token ? animals.list : EMPTY;
}

const EMPTY: MyDangerAnimal[] = [];
