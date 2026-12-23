import { cx } from '@/components/ui/cx';

export interface WeightCurveProps {
  /** Pesées en kg, régulièrement espacées, de la plus ancienne à la dernière. */
  weights: number[];
  /** Repères sous la première et la dernière pesée (« il y a 12 mois », « il y a 12 jours »). */
  from: string;
  to: string;
  locale: string;
  /** Description de la courbe (« de 28,6 kg à 29,8 kg en un an »). */
  label: string;
  className?: string;
}

const W = 320;
const H = 120;
const PAD = { top: 12, right: 12, bottom: 22, left: 34 };

/**
 * Courbe de poids au trait (aperçus de l'accueil) : filets `--line`, tracé à l'encre mousse,
 * valeurs en mono. Même lecture que la courbe du carnet, aux jetons du système.
 */
export function WeightCurve({ weights, from, to, locale, label, className }: WeightCurveProps) {
  const min = Math.min(...weights) - 0.2;
  const max = Math.max(...weights) + 0.2;
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (i / Math.max(1, weights.length - 1)) * innerW;
  const y = (kg: number) => PAD.top + innerH - ((kg - min) / (max - min)) * innerH;
  const kgFormat = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const ticks = [min + 0.2, (min + max) / 2, max - 0.2];
  const path = weights.map((kg, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(kg).toFixed(1)}`).join(' ');
  const bounds = [
    { text: from, x: PAD.left, anchor: 'start' },
    { text: to, x: W - PAD.right, anchor: 'end' },
  ] as const;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className={cx('h-auto w-full', className)}>
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} stroke="var(--line)" strokeWidth="1" />
          <text x={PAD.left - 6} y={y(tick) + 3.5} textAnchor="end" fontSize="10" fill="var(--ink-2)" className="font-mono">
            {kgFormat.format(tick)}
          </text>
        </g>
      ))}
      <path d={path} fill="none" stroke="var(--accent)" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
      {weights.map((kg, i) => (
        <circle key={i} cx={x(i)} cy={y(kg)} r="3" fill="var(--surface)" stroke="var(--accent)" strokeWidth="1.5" />
      ))}
      {bounds.map((bound) => (
        <text key={bound.anchor} x={bound.x} y={H - 6} textAnchor={bound.anchor} fontSize="10" fill="var(--ink-2)" className="font-mono">
          {bound.text}
        </text>
      ))}
    </svg>
  );
}
