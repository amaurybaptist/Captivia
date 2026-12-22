import { toQuery } from '@/lib/habitat/studio/snapshot';
import type { Scenario } from '@/lib/habitat/game/types';

/** L'habitat corrigé, ouvert dans l'atelier avec sa taille et sa disposition. */
export const studioHref = ({ right }: Scenario) => `/habitat?${toQuery({ speciesId: right.speciesId, dimensions: right.dimensions, variant: right.variant })}`;
