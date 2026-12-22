'use client';

import { LegislationBody } from '../../../species/[id]/_components/sections';
import type { SpeciesLegislationData } from './types';

export default function SpeciesLegislationTab({ speciesLegislation, latin }: { speciesLegislation: SpeciesLegislationData | null; latin?: string }) {
  return (
    <div className="grid gap-5">
      <LegislationBody legislation={speciesLegislation} latin={latin} />
    </div>
  );
}
