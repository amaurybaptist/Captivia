'use client';

import type { ReactNode } from 'react';
import { ChartFrame, type ChartReading } from './ChartFrame';
import { niceScale, timeTicks, type TimeTickUnit } from './scale';
import { useElementWidth, useInspector } from './useInspector';

export interface TimePoint {
  id: string;
  at: Date;
  value: number;
  /** Hors de la plage : losange, en plus de la couleur. */
  outside?: boolean;
}

const HEIGHT = 168;
const PAD = { top: 8, right: 10, bottom: 24, left: 52 };
/** Écart minimal entre deux points pour les marquer tous. */
const MARKER_GAP = 12;

const TICK_FORMAT: Record<TimeTickUnit, Intl.DateTimeFormatOptions> = {
  hour: { hour: '2-digit', minute: '2-digit' },
  day: { day: 'numeric', month: 'short' },
  month: { month: 'short', year: '2-digit' },
  year: { year: 'numeric' },
};

/**
 * Une mesure dans le temps (abscisse proportionnelle à la date) avec, derrière, la plage conseillée.
 * `stems` : événements isolés (changements d'eau), des traits depuis zéro au lieu d'une courbe.
 */
export default function TimeChart({
  points,
  from,
  to,
  band,
  floor,
  ceil,
  locale,
  label,
  summary,
  variant = 'line',
  formatTick,
  describe,
}: {
  points: TimePoint[];
  from: Date;
  to: Date;
  band?: { min: number | null; max: number | null } | null;
  /** Limites physiques de la mesure (0 pour une concentration, 100 pour un pourcentage). */
  floor?: number;
  ceil?: number;
  locale: string;
  label: string;
  summary: ReactNode;
  variant?: 'line' | 'stems';
  formatTick: (value: number) => string;
  describe: (point: TimePoint) => ChartReading;
}) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const innerW = Math.max(40, width - PAD.left - PAD.right);
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const bounds = [band?.min, band?.max].filter((v): v is number => v !== null && v !== undefined);
  const scale = niceScale([...points.map((p) => p.value), ...bounds, ...(variant === 'stems' ? [0] : [])], { floor, ceil });
  const start = from.getTime();
  const span = Math.max(1, to.getTime() - start);
  const x = (at: Date) => PAD.left + ((at.getTime() - start) / span) * innerW;
  const y = (value: number) => PAD.top + innerH - ((value - scale.min) / (scale.max - scale.min)) * innerH;

  const xs = points.map((p) => x(p.at));
  const inspector = useInspector(xs);
  const active = inspector.active === null ? null : points[inspector.active];
  const ticks = timeTicks(from, to, Math.max(2, Math.floor(innerW / 72)));
  const tickFormat = new Intl.DateTimeFormat(locale, TICK_FORMAT[ticks.unit]);
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xs[i].toFixed(1)},${y(p.value).toFixed(1)}`).join('');

  /** Un point est marqué s'il a la place, s'il est hors plage, ou s'il est le dernier. */
  const roomy = xs.every((value, i) => i === 0 || value - xs[i - 1] >= MARKER_GAP);
  const marked = (p: TimePoint, i: number) => roomy || p.outside || i === points.length - 1 || p === active;
  const bandTop = band ? y(band.max ?? scale.max) : 0;
  const bandBottom = band ? y(band.min ?? scale.min) : 0;

  return (
    <div ref={ref}>
      <ChartFrame
        label={label}
        width={width}
        height={HEIGHT}
        summary={summary}
        count={points.length}
        x={inspector.active === null ? null : xs[inspector.active]}
        reading={describe(active ?? points[points.length - 1])}
        inspector={inspector}
      >
        {band ? <rect x={PAD.left} y={bandTop} width={innerW} height={Math.max(0, bandBottom - bandTop)} fill="var(--accent-soft)" /> : null}
        {scale.ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={PAD.left + innerW} y1={y(tick)} y2={y(tick)} stroke="var(--line)" strokeWidth={1} />
            <text x={PAD.left - 8} y={y(tick) + 4} textAnchor="end" fontSize={11} fill="var(--ink-2)">
              {formatTick(tick)}
            </text>
          </g>
        ))}
        {bounds.map((bound) => (
          <line key={bound} x1={PAD.left} x2={PAD.left + innerW} y1={y(bound)} y2={y(bound)} stroke="var(--ink-2)" strokeWidth={1.5} strokeDasharray="6 4" />
        ))}
        {ticks.ticks.map((tick) => {
          const at = x(tick);
          return (
            <text key={tick.getTime()} x={at} y={HEIGHT - 6} textAnchor={at > width - 28 ? 'end' : at < PAD.left + 14 ? 'start' : 'middle'} fontSize={11} fill="var(--ink-2)">
              {tickFormat.format(tick)}
            </text>
          );
        })}
        {active ? <line x1={x(active.at)} x2={x(active.at)} y1={PAD.top} y2={PAD.top + innerH} stroke="var(--ink-2)" strokeWidth={1} /> : null}
        {variant === 'line' ? (
          <path d={path} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          points.map((p, i) => <line key={p.id} x1={xs[i]} x2={xs[i]} y1={y(0)} y2={y(p.value)} stroke="var(--accent)" strokeWidth={2} />)
        )}
        {points.map((p, i) => {
          if (!marked(p, i)) return null;
          const [cx, cy, r] = [xs[i], y(p.value), p === active ? 6 : 4];
          return p.outside ? (
            <path key={p.id} d={`M${cx},${cy - r - 2}L${cx + r + 2},${cy}L${cx},${cy + r + 2}L${cx - r - 2},${cy}Z`} fill="var(--warn)" stroke="var(--surface)" strokeWidth={2} />
          ) : (
            <circle key={p.id} cx={cx} cy={cy} r={r} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />
          );
        })}
      </ChartFrame>
    </div>
  );
}
