'use client';

import { useEffect, useRef, useState } from 'react';
import { footprint, OUTSIDE } from '@/lib/habitat/studio/layout';
import type { Dimensions, SceneItem } from '@/lib/habitat/studio/types';
import type { MarkerState, SceneMarker } from './StudioScene';

export interface StudioPlanProps {
  dimensions: Dimensions;
  items: SceneItem[];
  markers: SceneMarker[];
  title: string;
  measures: { width: string; depth: string };
  activeItemId?: string | null;
  /** À l'écran d'un téléphone : cotes et repères gardent une taille lisible et touchable, quelle que soit la cuve. */
  legible?: boolean;
  /** Toucher un repère libre (jeu). Le plan reste une image pour les lecteurs d'écran : la liste fait la même chose. */
  onSelect?: (itemId: string) => void;
}

/** Deux décimales : le même texte côté serveur et côté navigateur. */
const r = (n: number) => Math.round(n * 100) / 100;

const FILL: Record<MarkerState, string> = { open: 'var(--surface)', due: 'var(--surface)', picked: 'var(--accent)', found: 'var(--ok)', missed: 'var(--warn)', wrong: 'var(--surface)' };
/** Fond clair : contour et chiffre foncés. */
const PALE = new Set<MarkerState>(['open', 'due', 'wrong']);

/** Repères du jeu, posés librement : ils s'écartent les uns des autres et restent dans la cuve. */
function spread(markers: SceneMarker[], d: Dimensions, radius: number) {
  const edge = radius * 1.2;
  const gap = radius * 2.3;
  const list = markers.flatMap((marker) => (marker.position && marker.state ? [{ marker, x: marker.position[0] * 100 + d.width / 2, y: marker.position[2] * 100 + d.depth / 2 }] : []));
  for (let pass = 0; pass < 12; pass += 1) {
    list.forEach((a, i) => {
      list.slice(i + 1).forEach((b) => {
        const dx = b.x - a.x || 0.01;
        const dy = b.y - a.y;
        const distance = Math.hypot(dx, dy);
        if (distance >= gap) return;
        const push = (gap - distance) / 2 / distance;
        a.x -= dx * push;
        a.y -= dy * push;
        b.x += dx * push;
        b.y += dy * push;
      });
    });
    for (const point of list) {
      point.x = Math.min(d.width - edge, Math.max(edge, point.x));
      point.y = Math.min(d.depth - edge, Math.max(edge, point.y));
    }
  }
  return list.map(({ marker, x, y }) => ({ marker, x: r(x), y: r(y) }));
}

/** Plan coté vu du dessus : imprimable, et solution de repli quand la 3D n'est pas disponible. */
export function StudioPlan({ dimensions: d, items, markers, title, measures, activeItemId, legible, onSelect }: StudioPlanProps) {
  const pad = Math.max(9, d.width * 0.07);
  const unit = Math.max(d.width, d.depth);
  const vw = d.width + pad * 1.6;
  const vh = d.depth + pad * 1.6;
  // Taille réelle du dessin : une cuve carrée est limitée par la hauteur, une cuve longue par la largeur.
  const drawing = useRef<SVGSVGElement>(null);
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    if (!legible || !drawing.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => setBox({ width: Math.round(width), height: Math.round(height) }));
    observer.observe(drawing.current);
    return () => observer.disconnect();
  }, [legible]);
  const px = box?.width && box.height ? Math.max(vw / box.width, vh / box.height) : 0;
  const radius = Math.max(unit * 0.026, px * 12);
  const reach = Math.max(unit * 0.05, px * 22);
  const placed = spread(markers, d, radius);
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
    <svg ref={drawing} viewBox={`${r(-pad)} ${r(-pad * 0.4)} ${r(vw)} ${r(vh)}`} role="img" aria-label={title} className="block h-auto w-full">
      <rect x={0} y={0} width={d.width} height={d.depth} fill="var(--surface)" stroke="var(--ink)" strokeWidth={r(unit * 0.006)} />
      {flat.map((item) => shape(item, false))}
      {above.map((item) => shape(item, true))}
      {/* Les zones à toucher dessous : elles se chevauchent sans jamais couvrir le numéro voisin. */}
      {onSelect ? placed.map(({ marker, x, y }) => <circle key={marker.itemId} cx={x} cy={y} r={r(reach)} fill="transparent" className="cursor-pointer" onClick={() => onSelect(marker.itemId)} />) : null}
      {placed.map(({ marker, x, y }) => (
        <g key={marker.itemId} data-state={marker.state} className={onSelect && 'cursor-pointer'} onClick={onSelect && (() => onSelect(marker.itemId))}>
          <circle cx={x} cy={y} r={r(radius)} fill={FILL[marker.state!]} stroke={PALE.has(marker.state!) ? 'var(--accent)' : 'var(--surface)'} strokeWidth={r(unit * 0.004)} strokeDasharray={marker.state === 'wrong' ? `${r(unit * 0.008)} ${r(unit * 0.006)}` : undefined} />
          <text x={x} y={y} fill={PALE.has(marker.state!) ? 'var(--ink)' : 'var(--on-accent)'} fontSize={r(radius * 1.15)} textAnchor="middle" dominantBaseline="central" fontFamily="var(--font-mono)">
            {marker.number}
          </text>
        </g>
      ))}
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
      <g fill="var(--ink-2)" fontSize={r(Math.max(unit * 0.028, px * 12))} fontFamily="var(--font-mono)" textAnchor="middle">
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
