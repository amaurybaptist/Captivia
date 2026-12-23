'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { cx } from '@/components/ui';
import { daysBetween, formatDay } from '@/lib/dates';
import { defaultWeightUnit, formatWeight, fromKilograms, type WeightUnit } from '@/lib/weight';
import { dayTicks, usefulPeriods, valueTicks, weightPoints, withinPeriod, type DayTick, type WeightPeriod } from '@/lib/weight-series';

interface WeightChartProps {
  measurements: Array<{ measuredAt: string; weightKg?: number | null }>;
  /** Unité de l'animal ; à défaut, celle que suggère la dernière pesée. */
  unit?: WeightUnit;
}

/** Au-delà, seuls le dernier point et le point lu portent une marque : la ligne suffit. */
const MAX_MARKERS = 30;
const H = 200;
const TOP = 26;
const BOTTOM = 28;
/** Chasse d'un caractère de la police mono, en em. */
const MONO = 0.61;

/**
 * Courbe de poids (SVG maison) : une seule série, placée à ses vraies dates, trait de 2 px à l'encre
 * mousse, grille en filet, dernière valeur étiquetée en bout de courbe. Le pointeur, le doigt ou les
 * flèches lisent la pesée la plus proche ; la liste sous la courbe tient lieu de tableau. Couleurs
 * par jetons : clair et sombre sans variante Tailwind.
 */
export default function WeightChart({ measurements, unit: wanted }: WeightChartProps) {
  const t = useTranslations();
  const locale = useLocale();
  // Le repère SVG suit la largeur réelle : textes à leur vraie taille, du mobile au bureau.
  const frameRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [period, setPeriod] = useState<WeightPeriod>('all');
  const [active, setActive] = useState<number | null>(null);

  const all = useMemo(() => weightPoints(measurements), [measurements]);
  const drawable = all.length >= 2;
  useEffect(() => {
    const el = frameRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(260, Math.round(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, [drawable]);

  if (!drawable) return null;

  const periods = usefulPeriods(all);
  const points = withinPeriod(all, periods.includes(period) ? period : 'all');
  const last = points[points.length - 1];
  const unit = wanted ?? defaultWeightUnit(last.kg);
  const label = (kg: number) => formatWeight(kg, locale, false, unit);

  const ticks = valueTicks(points.map((p) => fromKilograms(p.kg, unit)));
  const tickValue = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  // Marges au plus juste des étiquettes : sur téléphone, la place va à la courbe.
  const PAD = {
    top: TOP,
    bottom: BOTTOM,
    left: Math.max(24, Math.max(...ticks.map((tick) => tickValue.format(tick).length)) * 11 * MONO) + 10,
    right: Math.max(24, label(last.kg).length * 12 * MONO + 14),
  };
  const innerW = width - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const min = ticks[0];
  const max = ticks[ticks.length - 1];
  const span = Math.max(1, daysBetween(points[0].day, last.day));
  const x = (day: string) => PAD.left + (daysBetween(points[0].day, day) / span) * innerW;
  const y = (value: number) => PAD.top + innerH - ((value - min) / (max - min)) * innerH;
  const at = points.map((p) => ({ ...p, x: points.length === 1 ? PAD.left + innerW : x(p.day), y: y(fromKilograms(p.kg, unit)) }));
  const line = at.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  const dates = points.length > 1 ? dayTicks(points[0].day, last.day, Math.floor(innerW / 68)) : [{ day: last.day, grain: 'day' as const }];
  const twoYears = points[0].day.slice(0, 4) !== last.day.slice(0, 4);
  const dateLabel = ({ day, grain }: DayTick) =>
    formatDay(
      day,
      locale,
      grain === 'year'
        ? { year: 'numeric' }
        : grain === 'month'
          ? { month: 'short', ...(twoYears ? { year: '2-digit' as const } : {}) }
          : { day: 'numeric', month: 'short' },
    );

  const nearest = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const position = ((event.clientX - box.left) / box.width) * width;
    let best = 0;
    for (let i = 1; i < at.length; i++) if (Math.abs(at[i].x - position) <= Math.abs(at[best].x - position)) best = i;
    setActive(best);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const from = active ?? at.length;
    const to = { ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: at.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    setActive(Math.min(at.length - 1, Math.max(0, to)));
  };
  const read = active !== null ? at[active] : undefined;

  return (
    <figure className="m-0 grid gap-3">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {/* Lecture de la pesée pointée ; sinon, l'étendue de ce qui est tracé. */}
        <p className="m-0 font-mono text-ui text-ink-2" aria-live="polite">
          {read ? (
            <>
              <strong className="font-medium text-ink">{label(read.kg)}</strong> · {formatDay(read.day, locale)}
            </>
          ) : (
            t('animals.measurements.chartRange', { from: formatDay(points[0].day, locale) ?? '', to: formatDay(last.day, locale) ?? '' })
          )}
        </p>
        {periods.length > 0 ? (
          <div role="group" aria-label={t('animals.measurements.period')} className="flex gap-1 rounded-control border border-line p-1">
            {periods.map((option) => {
              const selected = option === (periods.includes(period) ? period : 'all');
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setPeriod(option);
                    setActive(null);
                  }}
                  className={cx(
                    'min-h-9 rounded-[4px] border-0 px-3 text-meta font-medium transition-colors pointer-coarse:min-h-11',
                    selected ? 'bg-accent-soft text-accent-text' : 'bg-transparent text-ink-2 hover:bg-sunken hover:text-ink',
                  )}
                >
                  {t(`animals.measurements.periods.${option}`)}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
      <div ref={frameRef}>
        {points.length < 2 ? (
          <p className="m-0 py-6 text-ui text-ink-2">{t('animals.measurements.periodTooShort')}</p>
        ) : (
          <svg
            viewBox={`0 0 ${width} ${H}`}
            className="block h-auto w-full touch-pan-y rounded-control font-mono"
            role="img"
            tabIndex={0}
            aria-label={t('animals.measurements.chartSummary', {
              count: points.length,
              first: label(points[0].kg),
              from: formatDay(points[0].day, locale) ?? '',
              last: label(last.kg),
              to: formatDay(last.day, locale) ?? '',
            })}
            onPointerMove={nearest}
            onPointerDown={nearest}
            onPointerLeave={() => setActive(null)}
            onKeyDown={onKeyDown}
            onBlur={() => setActive(null)}
          >
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} stroke="var(--line)" strokeWidth={1} />
                <text x={PAD.left - 8} y={y(tick) + 4} textAnchor="end" fontSize={11} fill="var(--ink-2)">
                  {tickValue.format(tick)}
                </text>
              </g>
            ))}
            <text x={PAD.left - 8} y={11} textAnchor="end" fontSize={11} fill="var(--ink-2)">
              {unit}
            </text>
            {dates.map((tick) => (
              <text key={tick.day} x={x(tick.day)} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--ink-2)">
                {dateLabel(tick)}
              </text>
            ))}
            {read ? <line x1={read.x} x2={read.x} y1={PAD.top} y2={PAD.top + innerH} stroke="var(--line-field)" strokeWidth={1} /> : null}
            <path d={line} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            {at.map((p, i) =>
              at.length <= MAX_MARKERS || i === at.length - 1 || i === active ? (
                <circle key={`${p.day}-${i}`} cx={p.x} cy={p.y} r={i === active ? 6 : 4} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />
              ) : null,
            )}
            <text x={at[at.length - 1].x + 10} y={at[at.length - 1].y + 4} fontSize={12} fontWeight={500} fill="var(--ink)">
              {label(last.kg)}
            </text>
          </svg>
        )}
      </div>
    </figure>
  );
}
