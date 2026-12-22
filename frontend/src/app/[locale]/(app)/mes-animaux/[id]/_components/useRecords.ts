import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';

export type RecordsStatus = 'loading' | 'ready' | 'error' | 'locked' | 'missing';

/** Une rubrique du carnet : ses entrées, son état, et de quoi la relire sans toucher aux autres. */
export interface Records<T> {
  items: T[];
  status: RecordsStatus;
  reload: () => Promise<void>;
}

interface State<T> {
  owner: string | null;
  items: T[];
  status: RecordsStatus;
}

/**
 * Charge une rubrique pour un animal, indépendamment des autres : une rubrique lente ou en échec ne
 * retient rien. Une réponse dépassée (autre animal, relecture plus récente, démontage) est ignorée.
 *
 * - Échec d'une relecture : les entrées déjà lues restent affichées, avec l'état `error`.
 * - 403 : `locked` (rubrique réservée à l'abonnement). 404 : `missing` (animal supprimé).
 * - 401 : lib/api a déjà tenté de rafraîchir la session et prévenu l'application ; jamais de
 *   déconnexion d'ici, une coupure passagère ne doit pas révoquer la session.
 *
 * `load` doit être stable (méthode de `api`) ; `null` tant que la rubrique ne doit pas être appelée.
 */
export function useRecords<T>(
  load: ((animalId: string, token: string) => Promise<T[]>) | null,
  animalId: string | null,
  userId: string | null,
  token: string | null,
): Records<T> {
  const [state, setState] = useState<State<T>>({ owner: null, items: [], status: 'loading' });
  const sequence = useRef(0);
  // Un jeton rafraîchi ne relance pas toute la fiche : seul un changement de compte la recharge.
  const tokenRef = useRef(token);
  useEffect(() => {
    tokenRef.current = token;
  }, [token]);
  const signedIn = token !== null;

  const reload = useCallback(async () => {
    const bearer = tokenRef.current;
    if (!load || !animalId || !userId || !signedIn || !bearer) return;
    const current = ++sequence.current;
    const answer = await load(animalId, bearer).then(
      (data) => ({ status: 'ready' as const, items: Array.isArray(data) ? data : [] }),
      (err: unknown) => {
        const code = err instanceof ApiError ? err.status : undefined;
        return { status: code === 403 ? ('locked' as const) : code === 404 ? ('missing' as const) : ('error' as const), err };
      },
    );
    if (current !== sequence.current) return;
    if (answer.status === 'error') console.error('Error loading animal records:', answer.err);
    setState((previous) => ({
      owner: animalId,
      items: answer.status === 'ready' ? answer.items : answer.status === 'error' && previous.owner === animalId ? previous.items : [],
      status: answer.status,
    }));
  }, [load, animalId, userId, signedIn]);

  useEffect(() => {
    void reload();
    const counter = sequence;
    return () => {
      counter.current++;
    };
  }, [reload]);

  // Changement d'animal : rien de la fiche précédente ne s'affiche, même le temps d'un rendu.
  const own = state.owner === animalId;
  return { items: own ? state.items : EMPTY, status: own ? state.status : 'loading', reload };
}

const EMPTY: never[] = [];

/** Entrées sur lesquelles raisonner (alertes, résumé) : `null` tant qu'elles ne sont pas connues. */
export function knownItems<T>(records: Records<T>): T[] | null {
  return records.status === 'ready' ? records.items : null;
}
