/**
 * Géométries procédurales de l'atelier : plantes, écorces, corps d'animaux. Tout est calculé ici, sans
 * téléchargement ni image. Chaque sommet porte un poids `aSway` (0 : fixe, 1 : bout qui ondule).
 */
import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';

export type Rgb = [number, number, number];
export const rgb = (hex: string): Rgb => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};
export const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function randomFrom(seed: number) {
  let state = (Math.floor(seed) * 1597334677) >>> 0 || 7;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const hashOf = (text: string) => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** Bruit lisse à trois dimensions, sans table : suffisant pour des écorces et des galets. */
export function noise(x: number, y: number, z: number): number {
  const hash = (i: number, j: number, k: number) => {
    const n = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const [xi, yi, zi] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const s = (t: number) => t * t * (3 - 2 * t);
  const [u, v, w] = [s(x - xi), s(y - yi), s(z - zi)];
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(hash(xi, yi, zi), hash(xi + 1, yi, zi), u), l(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u), v),
    l(l(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u), l(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u), v),
    w,
  );
}

/** Accumulateur de triangles : une plante entière tient dans une seule géométrie. */
export class Mesher {
  private positions: number[] = [];
  private colors: number[] = [];
  private sway: number[] = [];
  private index: number[] = [];

  vertex(p: Vector3 | [number, number, number], color: Rgb, sway = 0): number {
    const [x, y, z] = Array.isArray(p) ? p : [p.x, p.y, p.z];
    this.positions.push(x, y, z);
    this.colors.push(...color);
    this.sway.push(sway);
    return this.positions.length / 3 - 1;
  }

  face(a: number, b: number, c: number) {
    this.index.push(a, b, c);
  }

  quad(a: number, b: number, c: number, d: number) {
    this.index.push(a, b, c, a, c, d);
  }

  /** Lame courbe : une feuille de vallisnérie, une palme, un brin. */
  blade(options: { base: Vector3; direction: Vector3; length: number; width: number; droop: number; low: Rgb; high: Rgb; segments?: number; swayFrom?: number; swayTo?: number; round?: boolean }) {
    const { base, direction, length, width, droop, low, high, segments = 7, swayFrom = 0, swayTo = 1, round = false } = options;
    const side = new Vector3(-direction.z, 0, direction.x).normalize();
    if (side.lengthSq() < 0.01) side.set(1, 0, 0);
    let previous: [number, number] | null = null;
    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments;
      const p = base.clone().addScaledVector(direction, length * t);
      p.y -= droop * length * t * t;
      const profile = round ? Math.sin(Math.PI * Math.min(0.98, t * 0.94 + 0.05)) : Math.min(1, (1 - t) * 3) * 0.75 + 0.25 * (1 - t);
      const half = (width / 2) * Math.max(0.03, profile);
      const color = mix(low, high, t);
      const s = swayFrom + (swayTo - swayFrom) * t * t;
      const a = this.vertex(p.clone().addScaledVector(side, -half), color, s);
      const b = this.vertex(p.clone().addScaledVector(side, half), mix(color, high, 0.25), s);
      if (previous) this.quad(previous[0], previous[1], b, a);
      previous = [a, b];
    }
  }

  /** Tube de rayon variable le long d'une courbe : tiges, branches, corps. */
  tube(path: Vector3[], radius: (t: number) => [number, number], color: (t: number, angle: number) => Rgb, options: { sides?: number; sway?: (t: number) => number; roughness?: number; seed?: number } = {}) {
    const { sides = 10, sway = () => 0, roughness = 0, seed = 0 } = options;
    const rings: number[][] = [];
    const last = path.length - 1;
    for (let i = 0; i <= last; i += 1) {
      const t = i / last;
      const tangent = path[Math.min(last, i + 1)].clone().sub(path[Math.max(0, i - 1)]).normalize();
      const up = Math.abs(tangent.y) > 0.92 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
      const right = new Vector3().crossVectors(tangent, up).normalize();
      const over = new Vector3().crossVectors(right, tangent).normalize();
      const [ry, rz] = radius(t);
      const ring: number[] = [];
      for (let j = 0; j < sides; j += 1) {
        const angle = (j / sides) * Math.PI * 2;
        const rough = roughness ? 1 + (noise(path[i].x * 38 + seed, path[i].y * 38 + j * 0.9, path[i].z * 38) - 0.5) * roughness : 1;
        const p = path[i].clone().addScaledVector(over, Math.sin(angle) * ry * rough).addScaledVector(right, Math.cos(angle) * rz * rough);
        ring.push(this.vertex(p, color(t, angle), sway(t)));
      }
      rings.push(ring);
    }
    for (let i = 0; i < last; i += 1) {
      for (let j = 0; j < sides; j += 1) {
        const k = (j + 1) % sides;
        this.quad(rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j]);
      }
    }
    for (const [i, flip] of [[0, true], [last, false]] as const) {
      const [ry, rz] = radius(i / last);
      if (Math.max(ry, rz) < 1e-5) continue;
      const center = this.vertex(path[i], color(i / last, 0), sway(i / last));
      for (let j = 0; j < sides; j += 1) {
        const k = (j + 1) % sides;
        if (flip) this.face(center, rings[i][k], rings[i][j]);
        else this.face(center, rings[i][j], rings[i][k]);
      }
    }
  }

  ellipsoid(center: Vector3, radii: [number, number, number], color: (up: number, forward: number) => Rgb, options: { rings?: number; sides?: number; rough?: number; seed?: number; sway?: number } = {}) {
    const { rings = 10, sides = 14, rough = 0, seed = 0, sway = 0 } = options;
    const rows: number[][] = [];
    for (let i = 0; i <= rings; i += 1) {
      const phi = (i / rings) * Math.PI;
      const row: number[] = [];
      for (let j = 0; j < sides; j += 1) {
        const theta = (j / sides) * Math.PI * 2;
        const n: [number, number, number] = [Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta)];
        const bump = rough ? 1 + (noise(n[0] * 2.4 + seed, n[1] * 2.4 + seed * 0.3, n[2] * 2.4) - 0.5) * rough : 1;
        row.push(this.vertex([center.x + n[0] * radii[0] * bump, center.y + n[1] * radii[1] * bump, center.z + n[2] * radii[2] * bump], color(n[1], n[0]), sway));
      }
      rows.push(row);
    }
    for (let i = 0; i < rings; i += 1)
      for (let j = 0; j < sides; j += 1) {
        const k = (j + 1) % sides;
        this.quad(rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j]);
      }
  }

  /** Surface plane découpée (nageoire), dans le plan xy, éventail autour du premier point. */
  fin(points: [number, number, number][], color: (i: number) => Rgb, sway: (i: number) => number = () => 0) {
    const ids = points.map((p, i) => this.vertex(p, color(i), sway(i)));
    for (let i = 1; i < ids.length - 1; i += 1) this.face(ids[0], ids[i], ids[i + 1]);
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(this.colors), 3));
    geometry.setAttribute('aSway', new BufferAttribute(new Float32Array(this.sway), 1));
    geometry.setIndex(this.index);
    geometry.computeVertexNormals();
    return geometry;
  }
}

/* ── Plantes ─────────────────────────────────────────────────────────────────────────────────── */

const LEAF = { low: rgb('#2c5a34'), mid: rgb('#4f8a45'), high: rgb('#8fbf5f') };

export function ribbonPlant([w, h, z]: [number, number, number], seed: number) {
  const m = new Mesher();
  const r = randomFrom(seed);
  const n = 13;
  for (let i = 0; i < n; i += 1) {
    const a = r() * Math.PI * 2;
    const lean = 0.05 + r() * 0.16;
    const direction = new Vector3(Math.cos(a) * lean, 1, Math.sin(a) * lean).normalize();
    m.blade({
      base: new Vector3(Math.cos(a) * w * 0.16 * r(), 0, Math.sin(a) * z * 0.16 * r()),
      direction,
      length: h * (0.6 + r() * 0.44),
      width: 0.006 + r() * 0.006,
      droop: 0.04,
      low: LEAF.low,
      high: mix(LEAF.mid, LEAF.high, r()),
      segments: 9,
    });
  }
  return m.build();
}

export function stemPlant([w, h, z]: [number, number, number], seed: number) {
  const m = new Mesher();
  const r = randomFrom(seed);
  const red = r() > 0.55;
  const high = red ? rgb('#c2634a') : rgb('#9ccb62');
  for (let s = 0; s < 7; s += 1) {
    const a = (s / 7) * Math.PI * 2 + r();
    const x = Math.cos(a) * w * 0.3 * r();
    const zz = Math.sin(a) * z * 0.3 * r();
    const height = h * (0.6 + r() * 0.4);
    const whorls = Math.max(5, Math.round(height / 0.016));
    const top = new Vector3(x + (r() - 0.5) * w * 0.4, height, zz + (r() - 0.5) * z * 0.4);
    const base = new Vector3(x, 0, zz);
    const path = Array.from({ length: 6 }, (_, i) => base.clone().lerp(top, i / 5));
    m.tube(path, () => [0.0012, 0.0012], () => LEAF.low, { sides: 5, sway: (t) => t * t * 0.8 });
    for (let i = 1; i <= whorls; i += 1) {
      const t = i / whorls;
      const p = base.clone().lerp(top, t);
      const leaves = 5;
      for (let k = 0; k < leaves; k += 1) {
        const b = (k / leaves) * Math.PI * 2 + i * 0.7;
        const color = mix(LEAF.mid, high, t * t);
        m.blade({ base: p, direction: new Vector3(Math.cos(b), 0.5, Math.sin(b)).normalize(), length: 0.02 * (1.15 - t * 0.5), width: 0.007, droop: 0.2, low: mix(LEAF.low, color, 0.6), high: color, segments: 2, swayFrom: t * t * 0.8, swayTo: t * t * 0.85, round: true });
      }
    }
  }
  return m.build();
}

export function broadPlant([w, h, z]: [number, number, number], seed: number) {
  const m = new Mesher();
  const r = randomFrom(seed);
  const n = 11;
  const spread = Math.min(w, z * 1.4) * 0.5;
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2 + r() * 0.5;
    const inner = i % 3 === 0;
    const reach = spread * (inner ? 0.35 : 0.62);
    const rise = h * (inner ? 0.66 : 0.4) * (0.8 + r() * 0.3);
    const tip = new Vector3(Math.cos(a) * reach, rise, Math.sin(a) * reach);
    const path = Array.from({ length: 5 }, (_, k) => new Vector3(tip.x * (k / 4), tip.y * Math.sin((k / 4) * (Math.PI / 2)), tip.z * (k / 4)));
    m.tube(path, () => [0.0016, 0.0016], () => LEAF.mid, { sides: 5, sway: (t) => t * 0.3 });
    m.blade({ base: tip, direction: new Vector3(Math.cos(a), 0.45, Math.sin(a)).normalize(), length: spread * 0.72, width: spread * 0.36, droop: 0.55, low: rgb('#2e6338'), high: mix(LEAF.mid, LEAF.high, r() * 0.6), segments: 7, swayFrom: 0.3, swayTo: 0.55, round: true });
  }
  return m.build();
}

export function fernPlant([w, h, z]: [number, number, number], seed: number) {
  const m = new Mesher();
  const r = randomFrom(seed);
  const n = 13;
  const reach = Math.min(w, z * 1.5) * 0.55;
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2 + r() * 0.4;
    const out = reach * (0.55 + r() * 0.5);
    const rise = h * (0.6 + r() * 0.42);
    const steps = 13;
    const point = (t: number) => new Vector3(Math.cos(a) * out * t, rise * Math.sin(t * Math.PI * 0.62), Math.sin(a) * out * t);
    const path = Array.from({ length: steps + 1 }, (_, k) => point(k / steps));
    m.tube(path, (t) => [0.0014 * (1.2 - t), 0.0014 * (1.2 - t)], () => rgb('#5d6f3a'), { sides: 4, sway: (t) => t * 0.22 });
    for (let k = 2; k <= steps; k += 1) {
      const t = k / steps;
      const p = path[k];
      const tangent = path[k].clone().sub(path[k - 1]).normalize();
      const lateral = new Vector3(-Math.sin(a), 0, Math.cos(a));
      const size = out * 0.34 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.12));
      for (const sign of [-1, 1]) {
        const direction = lateral.clone().multiplyScalar(sign).addScaledVector(tangent, 0.55).normalize();
        m.blade({ base: p, direction, length: Math.max(0.006, size), width: Math.max(0.004, out * 0.075), droop: 0.22, low: rgb('#2f5f35'), high: mix(rgb('#5b8c46'), rgb('#93b865'), r() * 0.7), segments: 3, swayFrom: t * 0.22, swayTo: t * 0.26, round: true });
      }
    }
  }
  return m.build();
}

export function mossPatch([w, h, z]: [number, number, number], seed: number) {
  const m = new Mesher();
  const r = randomFrom(seed);
  m.ellipsoid(new Vector3(0, 0, 0), [w * 0.46, h * 0.7, z * 0.46], (up) => mix(rgb('#31572f'), rgb('#6f9a48'), Math.max(0, up)), { rough: 0.7, seed: seed % 13, rings: 8, sides: 18 });
  for (let i = 0; i < 150; i += 1) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * 0.96;
    const y = h * 0.62 * Math.sqrt(Math.max(0, 1 - d * d));
    m.blade({ base: new Vector3(Math.cos(a) * d * w * 0.46, y, Math.sin(a) * d * z * 0.46), direction: new Vector3((r() - 0.5) * 1.2, 1, (r() - 0.5) * 1.2).normalize(), length: h * (0.35 + r() * 0.35), width: 0.0022, droop: 0.2, low: rgb('#3d6a35'), high: rgb('#93b85c'), segments: 2, swayTo: 0.2 });
  }
  return m.build();
}

export function floatingPlant([w]: [number, number, number], seed: number) {
  const m = new Mesher();
  const r = randomFrom(seed);
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    m.blade({ base: new Vector3(Math.cos(a) * w * 0.05, 0.004, Math.sin(a) * w * 0.05), direction: new Vector3(Math.cos(a), 0.16, Math.sin(a)).normalize(), length: w * 0.44, width: w * 0.34, droop: 0.12, low: rgb('#4f8a45'), high: rgb('#a5cf72'), segments: 4, swayFrom: 0.05, swayTo: 0.1, round: true });
    m.blade({ base: new Vector3(0, 0, 0), direction: new Vector3((r() - 0.5) * 0.3, -1, (r() - 0.5) * 0.3).normalize(), length: 0.03 + r() * 0.035, width: 0.0012, droop: 0, low: rgb('#8b9a63'), high: rgb('#b7c08b'), segments: 4, swayTo: 0.35 });
  }
  return m.build();
}

export function leafLitter([w, , z]: [number, number, number], seed: number) {
  const m = new Mesher();
  const r = randomFrom(seed);
  const n = Math.min(60, Math.max(14, Math.round((w * z) / 0.0022)));
  for (let i = 0; i < n; i += 1) {
    const a = r() * Math.PI * 2;
    const color = mix(rgb('#6e4a2c'), rgb('#b98a52'), r());
    m.blade({ base: new Vector3((r() - 0.5) * w, 0.002 + r() * 0.012, (r() - 0.5) * z), direction: new Vector3(Math.cos(a), 0.1 + r() * 0.25, Math.sin(a)).normalize(), length: 0.035 + r() * 0.025, width: 0.018 + r() * 0.01, droop: 0.35, low: mix(color, rgb('#4b3120'), 0.4), high: color, segments: 4, swayTo: 0, round: true });
  }
  return m.build();
}

/* ── Bois, écorces et pierres ────────────────────────────────────────────────────────────────── */

const BARK = { deep: rgb('#4a3627'), mid: rgb('#7a5a3e'), light: rgb('#a98660') };
const barkColor = (seed: number) => (t: number, angle: number) => mix(BARK.deep, mix(BARK.mid, BARK.light, noise(t * 22, seed, 1)), 0.35 + 0.65 * noise(t * 60, angle * 3.2, seed));

function limb(m: Mesher, from: Vector3, to: Vector3, thickness: number, bend: number, seed: number, taper = 0.45) {
  const r = randomFrom(seed);
  const length = from.distanceTo(to);
  const steps = Math.max(8, Math.round(length / 0.02));
  const a = new Vector3((r() - 0.5) * bend, (r() - 0.5) * bend, (r() - 0.5) * bend);
  const b = new Vector3((r() - 0.5) * bend, (r() - 0.5) * bend, (r() - 0.5) * bend);
  const path = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    return from.clone().lerp(to, t).addScaledVector(a, Math.sin(Math.PI * t) * length).addScaledVector(b, Math.sin(2 * Math.PI * t) * length * 0.5);
  });
  m.tube(path, (t) => [thickness * (1 - t * (1 - taper)), thickness * (1 - t * (1 - taper))], barkColor(seed % 17), { sides: 9, roughness: 0.42, seed: seed % 29 });
  return path;
}

/** Racine aquatique : un tronc couché et des bras qui remontent. */
export function driftwood([w, h, z]: [number, number, number], seed: number) {
  const m = new Mesher();
  const r = randomFrom(seed);
  const t = Math.min(w, h * 1.6, z * 2) * 0.075;
  const trunk = limb(m, new Vector3(-w * 0.44, t * 0.7, z * 0.12), new Vector3(w * 0.34, h * 0.34, -z * 0.14), t, 0.16, seed, 0.6);
  const arms = 5;
  for (let i = 0; i < arms; i += 1) {
    const from = trunk[Math.floor(trunk.length * (0.18 + (i / arms) * 0.76))];
    const to = new Vector3(from.x + w * (0.02 + r() * 0.24) * (i % 2 ? 1 : -0.7), h * (0.5 + r() * 0.48), z * (r() - 0.5) * 0.9);
    const arm = limb(m, from, to, t * (0.62 - i * 0.05), 0.24, seed + i * 7 + 1, 0.22);
    if (i % 2 === 0) limb(m, arm[Math.floor(arm.length * 0.5)], new Vector3(to.x + w * 0.12, to.y * 0.82, to.z + z * 0.16), t * 0.26, 0.2, seed + i * 11 + 3, 0.25);
  }
  limb(m, trunk[2], new Vector3(-w * 0.36, 0, -z * 0.34), t * 0.5, 0.2, seed + 91, 0.4);
  return m.build();
}

/** Branche de grimpe : d'un angle bas à un angle haut, avec deux fourches. */
export function climbingBranch([w, h, z]: [number, number, number], seed: number) {
  const m = new Mesher();
  const r = randomFrom(seed);
  const t = Math.min(0.022, Math.max(0.006, Math.hypot(w, h) * 0.018));
  const main = limb(m, new Vector3(-w * 0.48, h * 0.03, 0), new Vector3(w * 0.48, h * 0.94, -z * 0.2), t, 0.09, seed, 0.62);
  for (let i = 0; i < 3; i += 1) {
    const from = main[Math.floor(main.length * (0.28 + i * 0.22))];
    limb(m, from, new Vector3(from.x + w * (i % 2 ? 0.22 : -0.2), from.y + h * (0.16 + r() * 0.2), from.z + 0.06 * (i % 2 ? 1 : -1)), t * 0.5, 0.18, seed + 5 + i, 0.4);
  }
  return m.build();
}

/** Demi-tube d'écorce posé au sol, ouvert aux deux bouts : le refuge le plus courant. */
export function corkHide([w, h, z]: [number, number, number], seed: number) {
  const m = new Mesher();
  const steps = 18;
  const arc = 16;
  const thickness = Math.min(0.012, h * 0.14);
  const color = barkColor(seed % 11);
  const shell = (offset: number, shade: number) => {
    const rows: number[][] = [];
    for (let i = 0; i <= steps; i += 1) {
      const x = (i / steps - 0.5) * w;
      const row: number[] = [];
      for (let j = 0; j <= arc; j += 1) {
        const a = (j / arc) * Math.PI;
        const bump = offset === 0 ? (noise(x * 46 + seed, j * 0.8, 3) - 0.5) * h * 0.16 : 0;
        const edge = 1 - Math.pow(Math.abs(i / steps - 0.5) * 2, 6) * 0.08 * noise(j, seed, 2);
        row.push(m.vertex([x * edge, Math.max(0, Math.sin(a) * (h - offset) + bump), Math.cos(a) * (z / 2 - offset) + bump * Math.cos(a)], mix([0.05, 0.035, 0.025], color(i / steps, a), shade)));
      }
      rows.push(row);
    }
    for (let i = 0; i < steps; i += 1)
      for (let j = 0; j < arc; j += 1) {
        if (offset === 0) m.quad(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]);
        else m.quad(rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]);
      }
    return rows;
  };
  const outer = shell(0, 1);
  const inner = shell(thickness, 0.32);
  for (const i of [0, steps]) for (let j = 0; j < arc; j += 1) {
    if (i === 0) m.quad(outer[i][j], inner[i][j], inner[i][j + 1], outer[i][j + 1]);
    else m.quad(outer[i][j], outer[i][j + 1], inner[i][j + 1], inner[i][j]);
  }
  return m.build();
}

export function corkPanel([w, h, z]: [number, number, number], seed: number) {
  const m = new Mesher();
  const nx = 14;
  const ny = 26;
  const color = barkColor(seed % 11);
  const rows: number[][] = [];
  for (let j = 0; j <= ny; j += 1) {
    const row: number[] = [];
    for (let i = 0; i <= nx; i += 1) {
      const u = i / nx - 0.5;
      const v = j / ny;
      const ridge = noise(u * 9 + seed, v * 3.2, 5) * 0.75 + noise(u * 24, v * 9, seed) * 0.25;
      const border = Math.min(1, (0.5 - Math.abs(u)) * 7) * Math.min(1, Math.min(v, 1 - v) * 9);
      row.push(m.vertex([u * w * (0.92 + noise(v * 5, seed, 1) * 0.12), v * h, z * (0.25 + ridge * 0.75) * border], color(v, u * 6)));
    }
    rows.push(row);
  }
  for (let j = 0; j < ny; j += 1) for (let i = 0; i < nx; i += 1) m.quad(rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]);
  return m.build();
}

const STONE: Record<'rock' | 'live_rock' | 'cave', [Rgb, Rgb]> = {
  rock: [rgb('#6d6a62'), rgb('#a7a294')],
  live_rock: [rgb('#6f5b46'), rgb('#c4ab86')],
  cave: [rgb('#6f5d4b'), rgb('#a48f74')],
};

const CORALLINE = rgb('#a2557f');

/** Galet, roche ou éboulis : quelques masses irrégulières qui s'interpénètrent. */
export function stone([w, h, z]: [number, number, number], seed: number, kind: 'rock' | 'live_rock') {
  const m = new Mesher();
  const r = randomFrom(seed);
  const [dark, light] = STONE[kind];
  const color = (up: number, f: number) => {
    const base = mix(dark, light, Math.min(1, Math.max(0, 0.35 + up * 0.35 + (noise(f * 7, up * 7, seed % 9) - 0.5) * 0.9)));
    if (kind === 'rock') return base;
    // Algues corallines : plaques mauves sur la roche beige.
    const patch = noise(f * 11 + 3, up * 9, (seed % 13) + 2);
    return mix(base, CORALLINE, Math.min(0.85, Math.max(0, (patch - 0.5) * 4)));
  };
  if (kind === 'rock') {
    m.ellipsoid(new Vector3(0, h * 0.42, 0), [w * 0.5, h * 0.58, z * 0.5], color, { rough: 0.55, rings: 14, sides: 20, seed: seed % 23 });
  } else {
    const lumps = 9;
    for (let i = 0; i < lumps; i += 1) {
      const level = i / lumps;
      const s = 0.36 - level * 0.16;
      m.ellipsoid(new Vector3((r() - 0.5) * w * (0.66 - level * 0.4), h * (0.16 + level * 0.66), (r() - 0.5) * z * (0.62 - level * 0.35)), [w * s, h * (0.24 - level * 0.06), z * s], color, { rough: 1.1, rings: 11, sides: 16, seed: (seed % 23) + i * 3.1 });
    }
  }
  return m.build();
}

/** Grotte : une coque de pierre et une entrée sombre en façade. */
export function cave([w, h, z]: [number, number, number], seed: number) {
  const m = new Mesher();
  const [dark, light] = STONE.cave;
  const rings = 11;
  const sides = 34;
  const rows: number[][] = [];
  const opening = (theta: number, up: number) => Math.abs(theta - Math.PI / 2) < 0.62 && up < 0.62;
  for (let i = 0; i <= rings; i += 1) {
    const phi = (i / rings) * (Math.PI / 2);
    const row: number[] = [];
    for (let j = 0; j < sides; j += 1) {
      const theta = (j / sides) * Math.PI * 2;
      const bump = 1 + (noise(Math.cos(theta) * 3 + seed, phi * 4, Math.sin(theta) * 3) - 0.5) * 0.34;
      const up = Math.cos(phi);
      row.push(m.vertex([Math.sin(phi) * Math.cos(theta) * (w / 2) * bump, up * h * bump, Math.sin(phi) * Math.sin(theta) * (z / 2) * bump], mix(dark, light, noise(j * 0.7, i * 0.9, seed % 7))));
    }
    rows.push(row);
  }
  for (let i = 0; i < rings; i += 1)
    for (let j = 0; j < sides; j += 1) {
      const k = (j + 1) % sides;
      const theta = ((j + 0.5) / sides) * Math.PI * 2;
      if (opening(theta, Math.cos(((i + 0.5) / rings) * (Math.PI / 2)))) continue;
      m.quad(rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j]);
    }
  m.ellipsoid(new Vector3(0, 0, -z * 0.02), [w * 0.43, h * 0.86, z * 0.43], () => [0.035, 0.028, 0.022], { rings: 8, sides: 16 });
  return m.build();
}
