import { footprint, OUTSIDE } from '@/lib/habitat/studio/layout';
import type { Dimensions, SceneItem } from '@/lib/habitat/studio/types';
import type { SceneMarker } from './StudioScene';

export interface StudioPlanProps {
  dimensions: Dimensions;
  items: SceneItem[];
  markers: SceneMarker[];
  title: string;
  measures: { width: string; depth: string };
  activeItemId?: string | null;
}

/** Deux décimales : le même texte côté serveur et côté navigateur. */
const r = (n: number) => Math.round(n * 100) / 100;

/** Plan coté vu du dessus : imprimable, et solution de repli quand la 3D n'est pas disponible. */
export function StudioPlan({ dimensions: d, items, markers, title, measures, activeItemId }: StudioPlanProps) {
  const pad = Math.max(9, d.width * 0.07);
  const unit = Math.max(d.width, d.depth);
  const numbers = new Map(markers.map((m) => [m.itemId, m]));
  const flat = items.filter((item) => !OUTSIDE.has(item.kind));
  const above = items.filter((item) => OUTSIDE.has(item.kind));
  const shape = (item: SceneItem, outline: boolean) => {
    const [w, z] = footprint(item).map((n) => r(n * 100));
    const x = r(item.position[0] * 100 + d.width / 2);
    const y = r(item.position[2] * 100 + d.depth / 2);
    const soft = ['ribbon_plant', 'stem_plant', 'broad_plant', 'fern', 'moss', 'floating_plant', 'leaf_litter'].includes(item.kind);
    return (
      <rect
        key={item.id}
        x={r(x - w / 2)}
        y={r(y - z / 2)}
        width={w}
        height={z}
        rx={soft ? r(Math.min(w, z) / 2) : 1}
        fill={outline ? 'none' : soft ? 'var(--accent-soft)' : 'var(--sunken)'}
        stroke={activeItemId === item.id ? 'var(--warn)' : soft ? 'var(--accent)' : 'var(--ink-3)'}
        strokeWidth={r(unit * (activeItemId === item.id ? 0.008 : 0.0035))}
        strokeDasharray={outline ? `${r(unit * 0.012)} ${r(unit * 0.01)}` : undefined}
      />
    );
  };
  return (
    <svg viewBox={`${r(-pad)} ${r(-pad * 0.4)} ${r(d.width + pad * 1.6)} ${r(d.depth + pad * 1.6)}`} role="img" aria-label={title} className="block h-auto w-full">
      <rect x={0} y={0} width={d.width} height={d.depth} fill="var(--surface)" stroke="var(--ink)" strokeWidth={r(unit * 0.006)} />
      {flat.map((item) => shape(item, false))}
      {above.map((item) => shape(item, true))}
      {/* Numéros en dernier : aucun élément ne les recouvre. */}
      {items.map((item) => {
        const marker = numbers.get(item.id);
        if (!marker) return null;
        const x = r(Math.min(d.width - unit * 0.025, Math.max(unit * 0.025, item.position[0] * 100 + d.width / 2)));
        const y = r(Math.min(d.depth - unit * 0.025, Math.max(unit * 0.025, item.position[2] * 100 + d.depth / 2)));
        return (
          <g key={item.id}>
            <circle cx={x} cy={y} r={r(unit * 0.021)} fill="var(--accent)" />
            <text x={x} y={y} fill="var(--on-accent)" fontSize={r(unit * 0.024)} textAnchor="middle" dominantBaseline="central" fontFamily="var(--font-mono)">
              {marker.number}
            </text>
          </g>
        );
      })}
      <g fill="var(--ink-2)" fontSize={r(unit * 0.028)} fontFamily="var(--font-mono)" textAnchor="middle">
        <text x={d.width / 2} y={r(d.depth + pad * 0.78)}>
          {measures.width}
        </text>
        <text x={r(-pad * 0.5)} y={d.depth / 2} transform={`rotate(-90 ${r(-pad * 0.5)} ${d.depth / 2})`}>
          {measures.depth}
        </text>
      </g>
    </svg>
  );
}
