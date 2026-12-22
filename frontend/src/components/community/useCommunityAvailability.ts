'use client';

import { useSyncExternalStore } from 'react';
import {
  COMMUNITY_BUILD_FLAG,
  followCommunityAvailability,
  getCommunityAvailability,
  subscribeCommunityAvailability,
  type CommunityAvailability,
} from '@/lib/community-availability';

/**
 * Disponibilité du volet (drapeau de build + sonde de l'API, voir src/lib/community-availability.ts).
 * Rendu serveur et hydratation : `unknown` (aucun lien tant que l'API n'a pas répondu), sauf volet
 * coupé au build (`unavailable` d'emblée, sans requête). `probe: false` : lit le résultat connu sans
 * interroger l'API (visiteur sans session, pour qui la sonde ne rendrait qu'un 401).
 */
export function useCommunityAvailability(probe = true): CommunityAvailability {
  return useSyncExternalStore(probe ? subscribeCommunityAvailability : followCommunityAvailability, getCommunityAvailability, () =>
    COMMUNITY_BUILD_FLAG === 'off' ? 'unavailable' : 'unknown',
  );
}
