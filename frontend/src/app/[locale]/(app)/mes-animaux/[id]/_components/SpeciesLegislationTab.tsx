'use client';

import { LegislationBody } from '../../../species/[id]/_components/sections';
import type { Species, SpeciesLegislationData } from './types';

export default function SpeciesLegislationTab({
  speciesLegislation,
  latin,
  euInvasive,
}: {
  speciesLegislation: SpeciesLegislationData | null;
  latin?: string;
  euInvasive?: Species['euInvasive'];
}) {
  return (
    <div className="grid gap-5">
      <LegislationBody legislation={speciesLegislation} latin={latin} euInvasive={euInvasive} />
    </div>
  );
}
