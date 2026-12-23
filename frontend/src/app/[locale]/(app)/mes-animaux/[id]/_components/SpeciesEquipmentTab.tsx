'use client';

import { EquipmentBody } from '../../../species/[id]/_components/sections';
import type { SpeciesEquipmentData } from './types';

export default function SpeciesEquipmentTab({ speciesEquipment, latin, category }: { speciesEquipment: SpeciesEquipmentData | null; latin?: string; category?: string | null }) {
  return (
    <div className="grid gap-5">
      <EquipmentBody equipment={speciesEquipment} latin={latin} category={category} />
    </div>
  );
}
