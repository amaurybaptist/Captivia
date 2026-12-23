'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { isGuestUser } from '@/lib/guest';

/** Nom de l'animal suivi sans compte (« Kaa vous suit… »), ou undefined (aucun, ou pas encore lu). */
export function useGuestAnimalName(): string | undefined {
  const { user, token } = useAuth();
  const guest = isGuestUser(user);
  const [name, setName] = useState<string | undefined>();

  useEffect(() => {
    if (!guest || !token) return;
    let cancelled = false;
    api
      .getMyAnimals(token)
      .then((animals) => {
        if (cancelled || !Array.isArray(animals)) return;
        const first = animals[0] as { name?: unknown } | undefined;
        if (typeof first?.name === 'string') setName(first.name);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [guest, token]);

  return name;
}
