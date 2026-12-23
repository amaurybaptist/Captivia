'use client';

import { EquipmentBody } from '../../../species/[id]/_components/sections';
import type { SpeciesEquipmentData } from './types';

export default function SpeciesEquipmentTab({ speciesEquipment, category }: { speciesEquipment: SpeciesEquipmentData; category?: string | null }) {
  return (
    <div className="grid gap-5">
      <EquipmentBody equipment={speciesEquipment} category={category} />
    </div>
  );
}
