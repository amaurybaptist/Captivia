'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import * as Tabs from '@radix-ui/react-tabs';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Card } from '@/components/ui';
import { FerretHealthAlert } from '@/components/species/FerretHealthAlert';
import { isWildSpecies } from '@/content/wild-species';
import { hasEquipment } from '@/lib/equipment';
import { speciesPath } from '@/lib/platform';
import type { SpeciesData } from '../../../species/[id]/_components/types';
import { SectionLoading } from './parts';
import type { SpeciesHealthData, SpeciesLegislationData, SpeciesEquipmentData, SpeciesFoodProduct } from './types';

// Un seul onglet est monté à la fois : son code n'est chargé qu'à la première activation.
const SpeciesHealthTab = dynamic(() => import('./SpeciesHealthTab'), { loading: () => <SectionLoading /> });
const SpeciesLegislationTab = dynamic(() => import('./SpeciesLegislationTab'), { loading: () => <SectionLoading /> });
const SpeciesEquipmentTab = dynamic(() => import('./SpeciesEquipmentTab'), { loading: () => <SectionLoading /> });
const SpeciesFoodTab = dynamic(() => import('./SpeciesFoodTab'), { loading: () => <SectionLoading /> });

interface Props {
  /** Fiche de l'espèce : alimentation sourcée, noms, lien vers la fiche complète. */
  species?: SpeciesData | null;
  speciesHealth: SpeciesHealthData | null;
  speciesLegislation: SpeciesLegislationData | null;
  speciesEquipment: SpeciesEquipmentData | null;
  speciesFood: SpeciesFoodProduct[];
}

const TAB_CLASS =
  'min-h-11 shrink-0 border-b-2 border-transparent px-3 text-ui font-medium text-ink-2 transition-colors ' +
  'hover:text-ink data-[state=active]:border-accent data-[state=active]:text-ink';

/**
 * Repères de l'espèce en onglets accessibles. « Matériel » n'apparaît que s'il apprend quelque
 * chose : une ligne « Enclos adapté à l'espèce » renvoie plutôt à la section Habitat de la fiche.
 * Animal sauvage : ni soins à la maison, ni matériel, comme sur sa fiche.
 */
export default function SpeciesInfoTabs({ species, speciesHealth, speciesLegislation, speciesEquipment, speciesFood }: Props) {
  const t = useTranslations();
  const latin = species?.profile?.scientificName ?? undefined;
  const wild = isWildSpecies(latin);
  const [chosenTab, setChosenTab] = useState<string | null>(null);
  const activeTab = chosenTab ?? (wild ? 'food' : 'health');
  const speciesId = species?.profile?.speciesId ?? species?.key;
  const tabs = [
    ...(wild ? [] : [{ id: 'health', label: t('species.health'), content: <div className="grid gap-5"><FerretHealthAlert speciesId={speciesId} /><SpeciesHealthTab speciesHealth={speciesHealth} /></div> }]),
    { id: 'food', label: t('species.food'), content: <SpeciesFoodTab species={species} speciesFood={speciesFood} /> },
    ...(!wild && hasEquipment(speciesEquipment?.recommendations, latin)
      ? [{ id: 'equipment', label: t('species.equipment'), content: <SpeciesEquipmentTab speciesEquipment={speciesEquipment} latin={latin} category={species?.profile?.category} /> }]
      : []),
    { id: 'legislation', label: t('species.legal'), content: <SpeciesLegislationTab speciesLegislation={speciesLegislation} latin={latin} euInvasive={species?.euInvasive} /> },
  ];

  return (
    <Card as="section" id="espece" padding="none" aria-labelledby="species-tabs-title" className="scroll-mt-20">
      <Tabs.Root value={activeTab} onValueChange={setChosenTab}>
        <div className="flex flex-wrap items-end justify-between gap-x-4 border-b border-line px-4 pt-4 sm:px-6">
          <h2 id="species-tabs-title" className="m-0 pb-3 font-display text-h4 font-semibold text-ink">
            {t('animals.sheet.speciesTitle')}
          </h2>
          <Tabs.List aria-label={t('animals.sheet.speciesTitle')} className="-mb-px flex max-w-full gap-1 overflow-x-auto">
            {tabs.map((tab) => (
              <Tabs.Trigger key={tab.id} value={tab.id} className={TAB_CLASS}>
                {tab.label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        </div>
        <div className="p-4 sm:p-6">
          {tabs.map((tab) => (
            <Tabs.Content key={tab.id} value={tab.id}>
              {activeTab === tab.id ? tab.content : null}
            </Tabs.Content>
          ))}
        </div>
      </Tabs.Root>
      {speciesId ? (
        <p className="m-0 border-t border-line px-4 py-2 sm:px-6">
          <Link href={`${speciesPath(speciesId)}#habitat`} className="inline-flex min-h-11 items-center text-ui text-accent-text underline decoration-1 underline-offset-2">
            {t('animals.sheet.habitatOnSpecies')}
          </Link>
        </p>
      ) : null}
    </Card>
  );
}
