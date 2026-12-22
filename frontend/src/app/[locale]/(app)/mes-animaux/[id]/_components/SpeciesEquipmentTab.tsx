'use client';

import { EquipmentBody } from '../../../species/[id]/_components/sections';
import type { SpeciesEquipmentData } from './types';

export default function SpeciesEquipmentTab({ speciesEquipment }: { speciesEquipment: SpeciesEquipmentData }) {
  return (
    <div className="grid gap-5">
      <EquipmentBody equipment={speciesEquipment} />
    </div>
  );
}
