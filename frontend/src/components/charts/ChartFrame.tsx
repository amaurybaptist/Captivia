'use client';

import type { ReactNode } from 'react';
import type { useInspector } from './useInspector';

/** Bandeau au-dessus du tracé : résumé au repos, valeur lue pendant l'inspection. */
export const STRIP = 44;

export interface ChartReading {
  /** Valeur, en premier : c'est elle qu'on cherche. */
  value: ReactNode;
  detail: ReactNode;
  /** Phrase complète pour les lecteurs d'écran. */
  text: string;
}

/**
 * Cadre commun des graphiques : bandeau, dessin SVG et zone de lecture (un seul arrêt de tabulation,
 * annoncé comme un curseur : « Température, 25,5 °C, 12 décembre »).
 */
export function ChartFrame({
  label,
  width,
  height,
  summary,
  count,
  x,
  reading,
  inspector,
  children,
}: {
  label: string;
  width: number;
  height: number;
  summary: ReactNode;
  count: number;
  /** Abscisse du point lu. */
  x: number | null;
  /** Point lu, ou le dernier au repos. */
  reading: ChartReading;
  inspector: ReturnType<typeof useInspector>;
  children: ReactNode;
}) {
  const { active, handlers } = inspector;
  // L'étiquette suit le point sans sortir du cadre.
  const anchor = x === null || width === 0 ? 0 : Math.min(1, Math.max(0, x / width));
  return (
    <div className="relative select-none">
      <div className="relative flex items-end pb-1.5" style={{ height: STRIP }} aria-hidden="true">
        {active === null ? (
          <p className="m-0 truncate text-meta text-ink-2">{summary}</p>
        ) : (
          <p
            className="absolute bottom-1.5 m-0 flex items-baseline gap-2 rounded-control bg-ink px-2.5 py-1 whitespace-nowrap text-paper"
            style={{ left: `${anchor * 100}%`, transform: `translateX(-${anchor * 100}%)` }}
          >
            <strong className="font-mono text-ui font-semibold">{reading.value}</strong>
            <span className="text-meta">{reading.detail}</span>
          </p>
        )}
      </div>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block max-w-full font-mono" aria-hidden="true">
        {children}
      </svg>
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-orientation="horizontal"
        aria-valuemin={1}
        aria-valuemax={count}
        aria-valuenow={(active ?? count - 1) + 1}
        aria-valuetext={reading.text}
        className="absolute inset-0 cursor-crosshair touch-pan-y rounded-control"
        {...handlers}
      />
    </div>
  );
}
