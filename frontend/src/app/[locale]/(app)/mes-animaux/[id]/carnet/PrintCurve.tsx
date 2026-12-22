import { daysBetween, formatDay } from '@/lib/dates';
import { formatWeight, fromKilograms, type WeightUnit } from '@/lib/weight';
import { dayTicks, valueTicks, weightPoints } from '@/lib/weight-series';

const H = 170;
const PAD = { top: 26, right: 72, bottom: 24, left: 44 };

interface Props {
  measurements: Array<{ measuredAt: string; weightKg?: number | null }>;
  unit: WeightUnit;
  locale: string;
  label: string;
}

/**
 * Courbe de poids du carnet imprimé : la même lecture que sur la fiche, figée. Dessinée avec les
 * seules couleurs de la feuille, elle reste entière dans le fichier HTML envoyé au vétérinaire.
 */
export default function PrintCurve(props: Props) {
  return (
    <>
      <Curve {...props} width={640} className="carnet-curve-wide" />
      {/* Téléphone : un dessin à sa largeur, plutôt que le grand réduit à des chiffres illisibles. */}
      <Curve {...props} width={320} className="carnet-curve-narrow" />
    </>
  );
}

function Curve({
  measurements,
  unit,
  locale,
  label,
  width: W,
  className,
}: Props & { width: number; className: string }) {
  const points = weightPoints(measurements);
  const first = points[0];
  const last = points[points.length - 1];
  if (points.length < 2 || first.day === last.day) return null;

  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const ticks = valueTicks(points.map((p) => fromKilograms(p.kg, unit)));
  const min = ticks[0];
  const max = ticks[ticks.length - 1];
  const x = (day: string) => PAD.left + (daysBetween(first.day, day) / daysBetween(first.day, last.day)) * innerW;
  const y = (kg: number) => PAD.top + innerH - ((fromKilograms(kg, unit) - min) / (max - min)) * innerH;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.day).toFixed(1)},${y(p.kg).toFixed(1)}`).join(' ');

  return (
    <svg className={`carnet-curve ${className}`} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <text x={PAD.left - 8} y={11} textAnchor="end">
        {unit}
      </text>
      {ticks.map((tick) => {
        const at = PAD.top + innerH - ((tick - min) / (max - min)) * innerH;
        return (
          <g key={tick}>
            <line x1={PAD.left} x2={W - PAD.right} y1={at} y2={at} stroke="var(--c-line)" />
            <text x={PAD.left - 8} y={at + 4} textAnchor="end">
              {number.format(tick)}
            </text>
          </g>
        );
      })}
      {dayTicks(first.day, last.day, Math.floor(innerW / 80)).map(({ day, grain }) => (
        <text key={day} x={x(day)} y={H - 4} textAnchor="middle">
          {formatDay(day, locale, grain === 'year' ? { year: 'numeric' } : grain === 'month' ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' })}
        </text>
      ))}
      <path d={path} fill="none" stroke="var(--c-accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(last.day)} cy={y(last.kg)} r={4} fill="var(--c-accent)" stroke="var(--c-paper)" strokeWidth={2} />
      <text className="carnet-curve-last" x={x(last.day) + 10} y={y(last.kg) + 4}>
        {formatWeight(last.kg, locale, false, unit)}
      </text>
    </svg>
  );
}
