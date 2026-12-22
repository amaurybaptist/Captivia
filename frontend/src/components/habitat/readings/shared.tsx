'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowDown, ArrowUp, Check, Minus } from 'lucide-react';
import { Badge, ExternalLink, cx } from '@/components/ui';
import { sourceHost } from '@/components/habitat/studio/format';
import type { ReadingField } from '@/lib/habitat/readings/api';
import type { HabitatKind, HabitatProfile, ReadingStatus } from '@/lib/habitat/readings/metrics';

const ICONS = { within: Check, tolerated: Minus, above: ArrowUp, below: ArrowDown } as const;

const ICON_TONES = { within: 'text-ok', tolerated: 'text-ink-2', above: 'text-warn', below: 'text-warn' } as const;
const BADGE_TONES = { within: 'ok', tolerated: 'neutral', above: 'warn', below: 'warn' } as const;

/** Icône d'appréciation : la forme dit déjà le sens, la couleur ne fait que l'appuyer. */
export function StatusIcon({ status }: { status: ReadingStatus }) {
  const Icon = ICONS[status];
  return <Icon size={14} strokeWidth={2.25} aria-hidden="true" className={cx('shrink-0', ICON_TONES[status])} />;
}

export function StatusBadge({ status }: { status: ReadingStatus }) {
  const t = useTranslations('habitatReadings');
  return (
    <Badge tone={BADGE_TONES[status]}>
      <span className="inline-flex items-center gap-1">
        <StatusIcon status={status} />
        {t(`status.${status}`)}
      </span>
    </Badge>
  );
}

/** « Source : rspca.org.uk » : on lit d'où vient un chiffre avant d'ouvrir la page. */
export function Sources({ urls }: { urls: string[] }) {
  const t = useTranslations('habitatReadings');
  return (
    <span className="text-ink-2">
      {t('source', { count: urls.length })}{' '}
      {urls.map((url, i) => (
        <span key={url}>
          {i > 0 ? ', ' : null}
          <ExternalLink href={url} className="text-accent-text underline decoration-1 underline-offset-2">
            {sourceHost(url)}
          </ExternalLink>
        </span>
      ))}
    </span>
  );
}

/** Nom d'une mesure : la température d'un terrarium se prend du côté frais, celle d'un aquarium dans l'eau. */
export function useFieldLabel() {
  const t = useTranslations('habitatReadings.fields');
  return (field: ReadingField, kind: HabitatKind, profile: Pick<HabitatProfile, 'hotspot' | 'ambient'>): string => {
    if (field !== 'temperatureC') return t(field);
    if (kind !== 'terrarium') return t('temperatureWater');
    return t(profile.hotspot && !profile.ambient ? 'temperatureCool' : 'temperatureAir');
  };
}

/** Texte secondaire d'un panneau. */
export function Note({ children }: { children: ReactNode }) {
  return <p className="m-0 text-ui text-ink-2">{children}</p>;
}
