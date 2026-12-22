'use client';

import type { ReactNode } from 'react';
import { ChartFrame, type ChartReading } from './ChartFrame';
import { niceScale } from './scale';
import { useElementWidth, useInspector } from './useInspector';

export interface Bar {
  key: string;
  value: number;
  /** Libellé sous la barre, court puis très court quand la place manque. */
  short: string;
  narrow: string;
}

const HEIGHT = 176;
const PAD = { top: 8, right: 4, bottom: 24, left: 56 };

/** Barres d'une seule série, dans l'ordre donné ; tout se lit au doigt et au clavier. */
export default function BarChart({
  bars,
  label,
  summary,
  formatTick,
  describe,
}: {
  bars: Bar[];
  label: string;
  summary: ReactNode;
  formatTick: (value: number) => string;
  describe: (bar: Bar) => ChartReading;
}) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const innerW = Math.max(40, width - PAD.left - PAD.right);
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const scale = niceScale([0, ...bars.map((b) => b.value)], { floor: 0, target: 3 });
  const slot = innerW / bars.length;
  const barW = Math.min(24, Math.max(4, slot - Math.max(2, slot * 0.35)));
  const y = (value: number) => PAD.top + innerH - (value / scale.max) * innerH;
  const xs = bars.map((_, i) => PAD.left + slot * (i + 0.5));
  const inspector = useInspector(xs);
  const { active } = inspector;

  return (
    <div ref={ref}>
      <ChartFrame
        label={label}
        width={width}
        height={HEIGHT}
        summary={summary}
        count={bars.length}
        x={active === null ? null : xs[active]}
        reading={describe(bars[active ?? bars.length - 1])}
        inspector={inspector}
      >
        {scale.ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={PAD.left + innerW} y1={y(tick)} y2={y(tick)} stroke={tick === 0 ? 'var(--line-strong)' : 'var(--line)'} strokeWidth={1} />
            <text x={PAD.left - 8} y={y(tick) + 4} textAnchor="end" fontSize={11} fill="var(--ink-2)">
              {formatTick(tick)}
            </text>
          </g>
        ))}
        {bars.map((bar, i) => {
          const left = xs[i] - barW / 2;
          const height = PAD.top + innerH - y(bar.value);
          const r = Math.min(4, height, barW / 2);
          return (
            <g key={bar.key}>
              {bar.value > 0 ? (
                <path
                  d={`M${left},${PAD.top + innerH}v${-(height - r)}q0,${-r} ${r},${-r}h${barW - 2 * r}q${r},0 ${r},${r}v${height - r}Z`}
                  fill={active === i ? 'var(--accent-strong)' : 'var(--accent)'}
                />
              ) : null}
              <text x={xs[i]} y={HEIGHT - 6} textAnchor="middle" fontSize={11} fontWeight={active === i ? 600 : 400} fill={active === i ? 'var(--ink)' : 'var(--ink-2)'}>
                {slot >= 38 ? bar.short : bar.narrow}
              </text>
            </g>
          );
        })}
      </ChartFrame>
    </div>
  );
}
