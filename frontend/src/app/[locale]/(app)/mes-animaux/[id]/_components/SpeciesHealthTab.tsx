'use client';

import { HealthBody } from '../../../species/[id]/_components/sections';
import type { SpeciesHealthData } from './types';

export default function SpeciesHealthTab({ speciesHealth }: { speciesHealth: SpeciesHealthData | null }) {
  return (
    <div className="grid gap-5">
      <HealthBody health={speciesHealth} />
    </div>
  );
}
