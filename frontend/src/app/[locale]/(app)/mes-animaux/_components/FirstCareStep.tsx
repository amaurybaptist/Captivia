'use client';

import type { RefObject } from 'react';
import { useTranslations } from 'next-intl';
import type { SpeciesRoutineTemplate } from '@/lib/api';
import { Button } from '@/components/ui';
import { RoutineTemplatePicker } from '@/components/care/RoutineTemplatePicker';

interface Props {
  animalId: string;
  name: string;
  token: string;
  templates: SpeciesRoutineTemplate[];
  headingRef: RefObject<HTMLHeadingElement | null>;
  headingLevel: 2 | 3;
  onAdded?: (count: number) => void;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
}

/** Dernière étape de l'ajout d'un animal : les soins conseillés pour son espèce. */
export default function FirstCareStep({ animalId, name, token, templates, headingRef, headingLevel, onAdded, onClose, onBusyChange }: Props) {
  const t = useTranslations();
  const Heading = `h${headingLevel}` as const;
  const empty = templates.length === 0;

  return (
    <div className="grid gap-4">
      <div className="grid gap-1">
        <Heading ref={headingRef} tabIndex={-1} className="m-0 font-display text-h4 font-semibold text-ink outline-none">
          {t('onboarding.careTitle', { name })}
        </Heading>
        <p className="m-0 max-w-prose text-ui text-ink-2">{t(empty ? 'onboarding.careNone' : 'onboarding.careText')}</p>
      </div>
      {empty ? (
        <div>
          <Button onClick={onClose}>{t('onboarding.careFinish')}</Button>
        </div>
      ) : (
        <RoutineTemplatePicker
          animalId={animalId}
          token={token}
          templates={templates}
          closeLabel={t('onboarding.careLater')}
          onAdded={onAdded}
          onClose={onClose}
          onBusyChange={onBusyChange}
        />
      )}
    </div>
  );
}
