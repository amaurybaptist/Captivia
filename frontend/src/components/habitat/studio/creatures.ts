/**
 * Silhouettes en volume des animaux de l'atelier, à l'échelle de leur longueur adulte publiée.
 * Ce sont des repères de taille, pas des planches d'identification. L'animal regarde vers +x, au sol en y = 0.
 */
import { Vector3 } from 'three';
import { BUILDERS, coat, lookOf, type Look } from './creatures-catalog';
import { Mesher, mix, noise, rgb, type Rgb } from './geometry';

type Paint = (t: number, up: number) => Rgb;
interface FishShape {
  /** Hauteur et épaisseur du corps, en part de la longueur. */
  height: number;
  thickness: number;
  paint: Paint;
  fin: Rgb;
  tail: 'fork' | 'veil' | 'round' | 'double';
  dorsal: number;
  anal: number;
}

const band = (t: number, center: number, half: number) => Math.abs(t - center) < half;

const FISH: Record<string, FishShape> = {
  betta: { height: 0.2, thickness: 0.12, paint: (t, up) => mix(rgb('#27406f'), rgb('#4d74b8'), 0.5 + up * 0.5 - t * 0.1), fin: rgb('#a83c4c'), tail: 'veil', dorsal: 0.32, anal: 0.42 },
  neon: { height: 0.22, thickness: 0.12, paint: (t, up) => (up > 0.05 && up < 0.6 && t < 0.88 ? rgb('#39b7e6') : up <= 0.05 && t > 0.45 ? rgb('#d2413d') : up >= 0.6 ? rgb('#5b6a52') : rgb('#d9dccd')), fin: rgb('#e6e4d8'), tail: 'fork', dorsal: 0.14, anal: 0.12 },
  guppy: { height: 0.2, thickness: 0.12, paint: (t, up) => mix(rgb('#b9b48f'), rgb('#e0843e'), Math.max(0, t * 1.3 - 0.4) + up * 0.1), fin: rgb('#e8913c'), tail: 'veil', dorsal: 0.2, anal: 0.08 },
  corydoras: { height: 0.28, thickness: 0.2, paint: (t, up) => mix(rgb('#d8cbb0'), rgb('#6d6a5a'), up > 0 ? 0.35 + noise(t * 14, up * 5, 1) * 0.65 : 0.1), fin: rgb('#c4b697'), tail: 'fork', dorsal: 0.22, anal: 0.08 },
  goldfish: { height: 0.34, thickness: 0.22, paint: (t, up) => mix(rgb('#f0b45c'), rgb('#dd6a24'), 0.5 + up * 0.5), fin: rgb('#ee9a4c'), tail: 'fork', dorsal: 0.2, anal: 0.12 },
  zebrafish: { height: 0.2, thickness: 0.12, paint: (_t, up) => (Math.sin(up * 11) > 0.1 ? rgb('#2f4a7a') : rgb('#e2d9a8')), fin: rgb('#d9d2ae'), tail: 'fork', dorsal: 0.12, anal: 0.16 },
  angelfish: { height: 0.62, thickness: 0.13, paint: (t) => (band(t, 0.12, 0.03) || band(t, 0.42, 0.045) || band(t, 0.86, 0.04) ? rgb('#2c2c2b') : rgb('#d9d5c4')), fin: rgb('#c6c0a9'), tail: 'fork', dorsal: 0.72, anal: 0.78 },
  platy: { height: 0.32, thickness: 0.17, paint: (t, up) => mix(rgb('#e68b3a'), rgb('#cf4a2a'), 0.4 + up * 0.4 + t * 0.2), fin: rgb('#d95b34'), tail: 'round', dorsal: 0.16, anal: 0.08 },
  dwarfgourami: { height: 0.4, thickness: 0.14, paint: (t, up) => (Math.sin(t * 44 + up * 3) > 0 ? rgb('#d1553a') : rgb('#5fa8b8')), fin: rgb('#c86a4a'), tail: 'round', dorsal: 0.2, anal: 0.22 },
  clownfish: { height: 0.36, thickness: 0.17, paint: (t) => (band(t, 0.25, 0.05) || band(t, 0.55, 0.055) || band(t, 0.9, 0.035) ? rgb('#f4f1e6') : rgb('#e5702a')), fin: rgb('#d9611f'), tail: 'round', dorsal: 0.16, anal: 0.12 },
};

function fish(length: number, shape: FishShape) {
  const m = new Mesher();
  const body = length * 0.76;
  const profile = (t: number) => Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.9)), 0.78) * (1 - t * 0.28);
  const steps = 24;
  const path = Array.from({ length: steps + 1 }, (_, i) => new Vector3(body * (0.5 - i / steps), 0, 0));
  const swayAt = (x: number) => Math.min(1, Math.max(0, (0.18 * body - x) / body));
  m.tube(path, (t) => [Math.max(0.0004, (length * shape.height * profile(t)) / 2), Math.max(0.0003, (length * shape.thickness * profile(t)) / 2)], (t, a) => shape.paint(t, Math.sin(a)), { sides: 16, sway: (t) => swayAt(body * (0.5 - t)) });
  const tailX = -body * 0.49;
  const tl = length * (shape.tail === 'veil' ? 0.4 : 0.24);
  const th = length * (shape.tail === 'veil' ? 0.36 : shape.tail === 'round' ? 0.17 : 0.19);
  const soft = mix(shape.fin, [1, 1, 1], 0.22);
  const outline: [number, number][] = shape.tail === 'fork' ? [[0, 0.04], [-0.8, 1], [-1, 0.94], [-0.62, 0.1], [-0.62, -0.1], [-1, -0.94], [-0.8, -1], [0, -0.04]] : [[0, 0.08], [-0.55, 0.92], [-0.92, 0.72], [-1, 0.26], [-1, -0.26], [-0.92, -0.72], [-0.55, -0.92], [0, -0.08]];
  m.fin([[tailX, 0, 0], ...outline.map(([x, y]) => [tailX + x * tl, y * th, 0] as [number, number, number])], (i) => (i === 0 ? shape.fin : soft), (i) => (i === 0 ? 0.62 : 1));
  const half = (length * shape.height) / 2;
  m.fin([[body * 0.12, half * 0.7, 0], [body * 0.02, half * 0.9 + length * shape.dorsal * 0.7, 0], [-body * 0.18, half * 0.78 + length * shape.dorsal, 0], [-body * 0.32, half * 0.62 + length * shape.dorsal * 0.35, 0], [-body * 0.3, half * 0.5, 0]], (i) => (i % 4 ? soft : shape.fin), (i) => (i % 4 ? 0.4 : 0.25));
  m.fin([[body * 0.02, -half * 0.7, 0], [-body * 0.1, -half * 0.8 - length * shape.anal * 0.8, 0], [-body * 0.28, -half * 0.6 - length * shape.anal, 0], [-body * 0.34, -half * 0.42, 0]], (i) => (i % 3 ? soft : shape.fin), (i) => (i % 3 ? 0.45 : 0.25));
  for (const side of [-1, 1]) {
    m.fin([[body * 0.2, -half * 0.2, side * length * shape.thickness * 0.42], [body * 0.06, -half * 0.5, side * (length * shape.thickness * 0.5 + length * 0.07)], [body * 0.02, -half * 0.1, side * (length * shape.thickness * 0.5 + length * 0.05)]], () => soft);
    m.ellipsoid(new Vector3(body * 0.375, half * 0.16, side * length * shape.thickness * 0.3), [length * 0.02, length * 0.02, length * 0.012], () => [0.02, 0.02, 0.02], { rings: 5, sides: 8 });
  }
  return m.build();
}

interface LizardShape {
  /** Part de la queue dans la longueur totale. */
  tail: number;
  girth: number;
  flat: number;
  head: number;
  leg: number;
  paint: Paint;
  curl?: boolean;
  fatTail?: boolean;
  casque?: boolean;
}
const spots = (base: string, spot: string, scale: number, cut: number): Paint => (t, up) => (up > -0.15 && noise(t * scale, up * 4 + 2, 3) > cut ? rgb(spot) : mix(rgb('#efe6d2'), rgb(base), Math.min(1, Math.max(0, up + 0.8))));

const LIZARDS: Record<string, LizardShape> = {
  leopard: { tail: 0.42, girth: 0.062, flat: 0.8, head: 0.058, leg: 0.12, paint: spots('#e2bd62', '#3c3226', 46, 0.62), fatTail: true },
  crested: { tail: 0.42, girth: 0.058, flat: 0.8, head: 0.066, leg: 0.12, paint: spots('#c08a52', '#e5cda0', 20, 0.62) },
  daygecko: { tail: 0.5, girth: 0.05, flat: 0.8, head: 0.048, leg: 0.12, paint: (t, up) => (up > 0.55 && t > 0.2 && t < 0.6 && noise(t * 40, up * 3, 1) > 0.62 ? rgb('#c9402c') : mix(rgb('#dfe8c4'), rgb('#3f9d44'), Math.min(1, Math.max(0, up + 0.8)))) },
  bearded: { tail: 0.55, girth: 0.085, flat: 0.62, head: 0.07, leg: 0.13, paint: spots('#c39a63', '#8a6440', 26, 0.58) },
  chameleon: { tail: 0.46, girth: 0.085, flat: 1.6, head: 0.07, leg: 0.12, paint: (t, up) => (Math.sin(t * 58) > 0.55 && up > -0.4 ? rgb('#d3b03f') : mix(rgb('#a9c26a'), rgb('#4d8a45'), Math.max(0, up))), curl: true, casque: true },
};

function lizard(length: number, shape: LizardShape) {
  const m = new Mesher();
  const steps = 46;
  const body = 1 - shape.tail;
  const clearance = length * (shape.girth * shape.flat + 0.012);
  const path = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const x = length * (body * 0.55 - t);
    if (t <= body || !shape.curl) {
      const s = Math.max(0, t - body * 0.7);
      return new Vector3(x, clearance * (t > body ? Math.max(0.35, 1 - (t - body) * 2.4) : 1), Math.sin(s * 6.2) * length * 0.1 + Math.sin(t * 7) * length * 0.012);
    }
    // Queue enroulée du caméléon.
    const u = (t - body) / shape.tail;
    const angle = u * Math.PI * 3.1;
    const radius = length * 0.115 * (1 - u * 0.72);
    return new Vector3(length * (body * 0.55 - body) - Math.sin(angle) * radius, clearance - length * 0.115 + Math.cos(angle) * radius, 0);
  });
  const radius = (t: number): [number, number] => {
    const g = shape.girth * length;
    let r: number;
    if (t < 0.13) r = shape.head * length * Math.pow(Math.sin(Math.PI * (0.16 + (t / 0.13) * 0.5)), 0.7);
    else if (t < 0.19) r = g * 0.68;
    else if (t < body) r = g * (0.72 + 0.32 * Math.sin((Math.PI * (t - 0.19)) / (body - 0.19)));
    else {
      const u = (t - body) / shape.tail;
      r = shape.fatTail ? g * (0.5 + 0.42 * Math.sin(Math.PI * Math.min(1, u * 1.25 + 0.1))) * (1 - u * 0.75) : g * 0.62 * Math.pow(1 - u, 1.1);
    }
    return [Math.max(0.0005, r * shape.flat), Math.max(0.0005, r / Math.sqrt(shape.flat))];
  };
  m.tube(path, radius, (t, a) => shape.paint(t, Math.sin(a)), { sides: 14 });
  const legColor = shape.paint(0.4, 0.4);
  const at = (t: number) => path[Math.round(t * steps)];
  for (const [t, forward] of [[0.22, 0.35], [body * 0.94, -0.28]] as const)
    for (const side of [-1, 1]) {
      const hip = at(t).clone();
      const l = shape.leg * length;
      const knee = hip.clone().add(new Vector3(l * forward * 0.6, l * 0.12, side * l * 0.72));
      const foot = new Vector3(knee.x + l * (forward > 0 ? 0.42 : 0.1), length * 0.006, knee.z + side * l * 0.3);
      m.tube([hip, hip.clone().lerp(knee, 0.5), knee, knee.clone().lerp(foot, 0.5), foot], (u) => [length * 0.017 * (1.15 - u * 0.5), length * 0.017 * (1.15 - u * 0.5)], () => legColor, { sides: 7 });
      for (let k = -1; k <= 1; k += 1) m.tube([foot, foot.clone().add(new Vector3(length * 0.028, -length * 0.003, k * length * 0.014))], () => [length * 0.0045, length * 0.0045], () => legColor, { sides: 5 });
    }
  for (const side of [-1, 1]) m.ellipsoid(at(0.07).clone().add(new Vector3(0, shape.head * length * shape.flat * 0.5, side * shape.head * length * 0.72)), [length * 0.013, length * 0.013, length * 0.009], () => [0.03, 0.025, 0.02], { rings: 6, sides: 8 });
  if (shape.casque) m.fin([[at(0.1).x + length * 0.02, clearance + length * 0.09, 0], [at(0.16).x, clearance + length * 0.19, 0], [at(0.2).x, clearance + length * 0.08, 0]], () => rgb('#5c8f48'));
  return m.build();
}

/** Du ventre au dos. Borné : au-delà de 1, `mix` sort de la teinte du dos et le brun vire au rouge. */
const flank = (belly: Rgb, back: Rgb, up: number, from: number): Rgb => mix(belly, back, Math.min(1, Math.max(0, up + from)));

/**
 * Python royal : fond brun-noir, taches fauves arrondies sur les flancs, qui rejoignent parfois le dos, ventre
 * crème. Les taches varient en longueur et en hauteur : à intervalles réguliers, elles feraient des anneaux.
 */
const BALL_PYTHON = { ground: rgb('#2a1f18'), tan: rgb('#a07a4a'), pale: rgb('#c4a271'), belly: rgb('#e0d6bf') };
const ballPython: Paint = (t, up) => {
  const at = t * 19 + noise(t * 9, 1, 5) * 0.8;
  const cell = Math.floor(at);
  const vary = noise(cell * 3.7, 2, 8);
  const reach = 0.5 + vary * 0.55;
  const inside = 1 - Math.hypot((at - cell - 0.5) / (0.36 + vary * 0.12), (up - 0.12) / reach);
  const blotch = Math.min(1, Math.max(0, inside * 3.2));
  const tan = mix(BALL_PYTHON.pale, BALL_PYTHON.tan, Math.min(1, Math.max(0, inside * 1.6)));
  const skin = t < 0.05 ? BALL_PYTHON.ground : mix(BALL_PYTHON.ground, tan, blotch);
  return flank(BALL_PYTHON.belly, skin, (up + 0.62) * 5, 0);
};

const SNAKES: Record<string, { girth: number; paint: Paint }> = {
  corn: { girth: 0.0125, paint: (t, up) => (up > 0.1 && Math.sin(t * 150) > 0.15 ? rgb('#a8412a') : flank(rgb('#e9ddc6'), rgb('#d98a4e'), up, 0.3)) },
  python: { girth: 0.026, paint: ballPython },
  hognose: { girth: 0.02, paint: (t, up) => (up > 0 && Math.sin(t * 120) > 0.1 ? rgb('#6d5337') : flank(rgb('#e6dabf'), rgb('#bfa071'), up, 0.4)) },
};

/** Le serpent est lové : sa longueur réelle est conservée le long de la spirale. */
function snake(length: number, shape: { girth: number; paint: Paint }) {
  const m = new Mesher();
  const r = shape.girth * length;
  const pitch = r * 2.5;
  const steps = 480;
  const inner = r * 2.2;
  // Longueur d'une spirale d'Archimède ≈ (R² − r²) / (2b), avec b = pas / 2π.
  const b = pitch / (2 * Math.PI);
  const outer = Math.sqrt(2 * b * length * 0.94 + inner * inner);
  const turns = (outer - inner) / b;
  const path = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const radius = Math.sqrt(outer * outer - t * (outer * outer - inner * inner));
    const angle = (radius - inner) / b;
    const ripple = Math.sin(angle * 1.5) * r * 0.25;
    return new Vector3(Math.cos(angle) * (radius + ripple), r * 0.95, Math.sin(angle) * (radius + ripple) * 0.86);
  });
  void turns;
  const head = 0.045;
  const girthAt = (t: number) => {
    if (t < head) {
      // Museau arrondi, tête large, puis cou.
      const u = t / head;
      const neck = Math.min(1, Math.max(0, (u - 0.45) / 0.55));
      return 0.8 * Math.sqrt(Math.min(1, u / 0.32 + 0.004)) * (1 - 0.32 * neck * neck * (3 - 2 * neck));
    }
    return Math.min(1, 0.544 + (t - head) * 4) * (t > 0.78 ? Math.max(0.05, 1 - (t - 0.78) / 0.23) : 1);
  };
  m.tube(path, (t) => [r * girthAt(t) * 0.92, r * girthAt(t)], (t, a) => shape.paint(t, Math.sin(a)), { sides: 28 });
  const eye = Math.round(head * 0.34 * steps);
  const across = path[eye + 1].clone().sub(path[eye - 1]).cross(new Vector3(0, 1, 0)).normalize();
  for (const side of [-1, 1])
    m.ellipsoid(path[eye].clone().addScaledVector(across, side * r * 0.66).add(new Vector3(0, r * 0.36, 0)), [r * 0.12, r * 0.12, r * 0.12], () => [0.02, 0.02, 0.02], { rings: 6, sides: 8 });
  return m.build();
}

function axolotl(length: number) {
  const m = new Mesher();
  const skin: Paint = (t, up) => mix(rgb('#f3c9c4'), rgb('#e9a6a6'), Math.max(0, up) * 0.6 + noise(t * 20, up * 3, 2) * 0.25);
  const steps = 34;
  const path = Array.from({ length: steps + 1 }, (_, i) => new Vector3(length * (0.45 - i / steps), length * 0.075, Math.sin((i / steps) * 4) * length * 0.035));
  m.tube(path, (t) => {
    const r = t < 0.2 ? 0.088 * Math.pow(Math.sin(Math.PI * (0.2 + t * 2.2)), 0.6) : t < 0.55 ? 0.066 : 0.066 * (1 - (t - 0.55) * 1.9);
    return [Math.max(0.0006, r * length * (t > 0.55 ? 1.25 : 0.78)), Math.max(0.0006, r * length * (t > 0.55 ? 0.42 : 1.02))];
  }, (t, a) => skin(t, Math.sin(a)), { sides: 14, sway: (t) => (t > 0.5 ? (t - 0.5) * 0.9 : 0) });
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k += 1) {
      const base = new Vector3(length * (0.265 - k * 0.02), length * (0.1 + k * 0.014), side * length * 0.075);
      const tip = base.clone().add(new Vector3(-length * (0.05 + k * 0.02), length * (0.05 + k * 0.03), side * length * (0.1 - k * 0.018)));
      m.tube([base, base.clone().lerp(tip, 0.5).add(new Vector3(0, length * 0.012, 0)), tip], (t) => [length * 0.014 * (1 - t * 0.7), length * 0.014 * (1 - t * 0.7)], () => rgb('#c4566a'), { sides: 6, sway: (t) => t * 0.3 });
    }
    for (const x of [0.2, -0.1]) {
      const hip = new Vector3(length * x, length * 0.055, side * length * 0.05);
      m.tube([hip, new Vector3(hip.x + length * 0.02, length * 0.03, side * length * 0.12), new Vector3(hip.x + length * 0.05, length * 0.004, side * length * 0.14)], (t) => [length * 0.014 * (1.1 - t * 0.5), length * 0.014 * (1.1 - t * 0.5)], () => rgb('#eeb5b0'), { sides: 6 });
    }
    m.ellipsoid(new Vector3(length * 0.37, length * 0.115, side * length * 0.058), [length * 0.01, length * 0.01, length * 0.008], () => [0.04, 0.03, 0.03], { rings: 5, sides: 7 });
  }
  return m.build();
}

function turtle(length: number, colors = { shell: '#4a3d2a', rim: '#7b6742', skin: '#4d4a35', line: '#d9c766' }, neck = 0.28) {
  const m = new Mesher();
  const shell = rgb(colors.shell);
  m.ellipsoid(new Vector3(0, length * 0.2, 0), [length * 0.5, length * 0.27, length * 0.35], (up, f) => mix(shell, rgb(colors.rim), noise(f * 7, up * 7, 1) * 0.8), { rings: 12, sides: 20 });
  m.ellipsoid(new Vector3(0, length * 0.13, 0), [length * 0.46, length * 0.1, length * 0.31], () => rgb('#a58d5d'));
  m.tube([new Vector3(length * 0.42, length * 0.17, 0), new Vector3(length * (0.42 + neck / 2), length * 0.2, 0), new Vector3(length * (0.42 + neck), length * 0.22, 0)], (t) => [length * (0.06 + t * 0.012), length * (0.06 + t * 0.02)], (_t, a) => (Math.abs(Math.sin(a) - 0.35) < 0.14 ? rgb(colors.line) : rgb(colors.skin)), { sides: 12 });
  for (const x of [0.3, -0.3]) for (const side of [-1, 1]) m.tube([new Vector3(length * x, length * 0.12, side * length * 0.25), new Vector3(length * (x + 0.06 * Math.sign(x)), length * 0.06, side * length * 0.4), new Vector3(length * (x + 0.14 * Math.sign(x)), length * 0.01, side * length * 0.44)], (t) => [length * 0.05 * (1.1 - t * 0.35), length * 0.05 * (1.1 - t * 0.35)], () => rgb('#5a553c'), { sides: 8 });
  return m.build();
}

/** `stout` : crapauds et grenouilles cornues, plus larges que longs. */
function frog(length: number, colors: { base: Rgb; belly: Rgb; mark: Rgb | null }, stout = 1) {
  const m = new Mesher();
  const skin = (up: number, f: number): Rgb => (colors.mark && noise(f * 3.4, up * 3.4, 4) > 0.52 ? colors.mark : mix(colors.belly, colors.base, Math.min(1, Math.max(0, up * 1.6 + 0.6))));
  m.ellipsoid(new Vector3(0, length * 0.3, 0), [length * 0.46, length * 0.26 * Math.sqrt(stout), length * 0.3 * stout], skin, { rings: 12, sides: 18 });
  m.ellipsoid(new Vector3(length * 0.34, length * 0.38, 0), [length * 0.24, length * 0.17, length * 0.25 * stout], skin, { rings: 10, sides: 16 });
  for (const side of [-1, 1]) {
    m.ellipsoid(new Vector3(length * 0.42, length * 0.5, side * length * 0.17), [length * 0.06, length * 0.06, length * 0.05], () => [0.03, 0.03, 0.03], { rings: 6, sides: 8 });
    const hind = [new Vector3(-length * 0.3, length * 0.24, side * length * 0.22), new Vector3(length * 0.02, length * 0.2, side * length * 0.46), new Vector3(-length * 0.32, length * 0.06, side * length * 0.5), new Vector3(length * 0.02, length * 0.02, side * length * 0.56)];
    m.tube(hind, (t) => [length * 0.075 * (1.1 - t * 0.7), length * 0.075 * (1.1 - t * 0.7)], () => colors.base, { sides: 8 });
    const fore = [new Vector3(length * 0.26, length * 0.24, side * length * 0.24), new Vector3(length * 0.32, length * 0.12, side * length * 0.38), new Vector3(length * 0.44, length * 0.015, side * length * 0.4)];
    m.tube(fore, (t) => [length * 0.045 * (1.1 - t * 0.4), length * 0.045 * (1.1 - t * 0.4)], () => colors.base, { sides: 7 });
  }
  return m.build();
}

function tarantula(span: number, colors = { body: '#2d2420', knee: '#c98a3f', fur: '#55443a' }) {
  const m = new Mesher();
  const dark = rgb(colors.body);
  const knee = rgb(colors.knee);
  m.ellipsoid(new Vector3(-span * 0.17, span * 0.14, 0), [span * 0.15, span * 0.11, span * 0.12], (up) => mix(dark, rgb(colors.fur), Math.max(0, up)), { rough: 0.2, rings: 10, sides: 14 });
  m.ellipsoid(new Vector3(span * 0.04, span * 0.12, 0), [span * 0.11, span * 0.06, span * 0.1], () => rgb('#5a4637'), { rings: 8, sides: 12 });
  for (const side of [-1, 1])
    for (let k = 0; k < 4; k += 1) {
      const a = (0.42 - k * 0.72) * 1.05;
      const direction = new Vector3(Math.sin(a + 0.42) , 0, side * Math.cos(a + 0.42));
      const base = new Vector3(span * 0.05, span * 0.12, side * span * 0.06);
      const path = [base, base.clone().addScaledVector(direction, span * 0.16).setY(span * 0.22), base.clone().addScaledVector(direction, span * 0.3).setY(span * 0.16), base.clone().addScaledVector(direction, span * 0.43).setY(span * 0.012)];
      m.tube(path, (t) => [span * 0.017 * (1.15 - t * 0.6), span * 0.017 * (1.15 - t * 0.6)], (t) => (t > 0.28 && t < 0.4 ? knee : dark), { sides: 7 });
    }
  return m.build();
}

function stickInsect(length: number, spiny: boolean) {
  const m = new Mesher();
  const color = spiny ? rgb('#8a7448') : rgb('#6f7f45');
  const rise = length * 0.12;
  m.tube(Array.from({ length: 14 }, (_, i) => new Vector3(length * (0.5 - i / 13), rise + (spiny ? Math.max(0, i / 13 - 0.6) * length * 0.5 : 0), 0)), (t) => [length * (spiny ? 0.036 : 0.016) * Math.max(0.25, Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.12))), length * (spiny ? 0.05 : 0.016) * Math.max(0.25, Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.12)))], () => color, { sides: 8 });
  for (const side of [-1, 1]) {
    for (const x of [0.36, 0.14, -0.04]) m.tube([new Vector3(length * x, rise, 0), new Vector3(length * (x + 0.05), rise * 1.7, side * length * 0.17), new Vector3(length * (x + 0.02), 0, side * length * 0.32)], () => [length * 0.008, length * 0.008], () => color, { sides: 5 });
    m.tube([new Vector3(length * 0.5, rise, 0), new Vector3(length * 0.68, rise * 1.5, side * length * 0.07)], () => [length * 0.003, length * 0.003], () => color, { sides: 4 });
  }
  return m.build();
}

function mantis(length: number, colors = { body: '#6f9a45', light: '#a6c56f' }) {
  const m = new Mesher();
  const green = rgb(colors.body);
  const light = rgb(colors.light);
  m.tube([new Vector3(-length * 0.5, length * 0.2, 0), new Vector3(-length * 0.2, length * 0.22, 0), new Vector3(length * 0.05, length * 0.26, 0)], (t) => [length * 0.05 * Math.sin(Math.PI * (0.15 + t * 0.7)), length * 0.06 * Math.sin(Math.PI * (0.15 + t * 0.7))], (_t, a) => mix(green, light, Math.max(0, Math.sin(a))), { sides: 10 });
  m.tube([new Vector3(length * 0.03, length * 0.25, 0), new Vector3(length * 0.2, length * 0.38, 0), new Vector3(length * 0.32, length * 0.5, 0)], (t) => [length * 0.022 * (1 + t * 0.3), length * 0.022 * (1 + t * 0.3)], () => green, { sides: 8 });
  m.ellipsoid(new Vector3(length * 0.36, length * 0.53, 0), [length * 0.03, length * 0.035, length * 0.06], () => light, { rings: 7, sides: 9 });
  for (const side of [-1, 1]) {
    m.tube([new Vector3(length * 0.27, length * 0.44, side * length * 0.02), new Vector3(length * 0.4, length * 0.3, side * length * 0.06), new Vector3(length * 0.5, length * 0.46, side * length * 0.05), new Vector3(length * 0.44, length * 0.36, side * length * 0.05)], (t) => [length * 0.016 * (1.2 - t * 0.6), length * 0.016 * (1.2 - t * 0.6)], () => green, { sides: 6 });
    for (const x of [0.04, -0.08]) m.tube([new Vector3(length * x, length * 0.23, 0), new Vector3(length * (x + (x > 0 ? 0.08 : -0.08)), length * 0.32, side * length * 0.2), new Vector3(length * (x + (x > 0 ? 0.14 : -0.16)), 0, side * length * 0.32)], () => [length * 0.007, length * 0.007], () => green, { sides: 5 });
    m.tube([new Vector3(length * 0.38, length * 0.56, side * length * 0.02), new Vector3(length * 0.56, length * 0.68, side * length * 0.1)], () => [length * 0.0025, length * 0.0025], () => green, { sides: 4 });
  }
  return m.build();
}

function hamster(length: number) {
  const m = new Mesher();
  const fur = (up: number, f: number): Rgb => mix(rgb('#f3ead9'), rgb('#cf9350'), Math.min(1, Math.max(0, up * 1.4 + 0.55 + (noise(f * 5, up * 5, 1) - 0.5) * 0.3)));
  m.ellipsoid(new Vector3(-length * 0.08, length * 0.3, 0), [length * 0.42, length * 0.3, length * 0.29], fur, { rings: 14, sides: 20 });
  m.ellipsoid(new Vector3(length * 0.3, length * 0.32, 0), [length * 0.24, length * 0.2, length * 0.21], fur, { rings: 12, sides: 16 });
  m.ellipsoid(new Vector3(length * 0.53, length * 0.29, 0), [length * 0.025, length * 0.02, length * 0.025], () => rgb('#c77d74'), { rings: 6, sides: 8 });
  for (const side of [-1, 1]) {
    m.ellipsoid(new Vector3(length * 0.2, length * 0.53, side * length * 0.15), [length * 0.03, length * 0.08, length * 0.065], () => rgb('#a56f56'), { rings: 8, sides: 10 });
    m.ellipsoid(new Vector3(length * 0.44, length * 0.38, side * length * 0.13), [length * 0.026, length * 0.03, length * 0.02], () => [0.03, 0.02, 0.02], { rings: 6, sides: 8 });
    for (const x of [0.24, -0.2]) m.ellipsoid(new Vector3(length * x, length * 0.04, side * length * 0.16), [length * 0.08, length * 0.035, length * 0.045], () => rgb('#e9cdb9'), { rings: 6, sides: 8 });
  }
  return m.build();
}

function shrimp(length: number, colors = { body: '#c8402f', light: '#ec8a73' }) {
  const m = new Mesher();
  const red = rgb(colors.body);
  const light = rgb(colors.light);
  const path = Array.from({ length: 16 }, (_, i) => {
    const t = i / 15;
    return new Vector3(length * (0.46 - t), length * (0.2 + 0.12 * Math.sin(Math.PI * t) - (t > 0.75 ? (t - 0.75) * 0.5 : 0)), 0);
  });
  m.tube(path, (t) => [length * 0.085 * Math.pow(Math.sin(Math.PI * Math.min(0.98, t * 0.8 + 0.14)), 0.7) * (1 - t * 0.35), length * 0.06 * Math.sin(Math.PI * Math.min(0.98, t * 0.8 + 0.14)) * (1 - t * 0.3)], (t, a) => mix(light, red, 0.5 + Math.sin(a) * 0.3 + (Math.sin(t * 40) > 0.4 ? 0.2 : 0)), { sides: 10 });
  m.fin([[-length * 0.5, length * 0.1, 0], [-length * 0.66, length * 0.16, length * 0.07], [-length * 0.7, length * 0.08, 0], [-length * 0.66, length * 0.16, -length * 0.07]], () => light);
  for (const side of [-1, 1]) {
    for (let k = 0; k < 5; k += 1) m.tube([new Vector3(length * (0.24 - k * 0.07), length * 0.18, side * length * 0.03), new Vector3(length * (0.28 - k * 0.09), length * 0.08, side * length * 0.09), new Vector3(length * (0.26 - k * 0.1), 0, side * length * 0.11)], () => [length * 0.006, length * 0.006], () => light, { sides: 4 });
    m.tube([new Vector3(length * 0.46, length * 0.24, side * length * 0.015), new Vector3(length * 0.7, length * 0.34, side * length * 0.08), new Vector3(length * 0.92, length * 0.24, side * length * 0.16)], () => [length * 0.004, length * 0.004], () => light, { sides: 4, sway: (t) => t * 0.4 });
  }
  return m.build();
}

/** Espèce du catalogue : ses teintes sur le corps de sa famille. */
function catalogCreature(length: number, look: Look) {
  const [family, base, second, belly = base, o = {}] = look;
  const paint = coat(look);
  switch (family) {
    case 'fish': {
      const body = o.body ?? 0.3;
      const deep = body > 0.6;
      return fish(length, { height: body, thickness: Math.min(0.2, body * 0.5), paint, fin: mix(rgb(second), rgb(belly), 0.4), tail: body > 0.36 ? 'round' : 'fork', dorsal: deep ? 0.12 : 0.13, anal: deep ? 0.12 : 0.09 });
    }
    case 'lizard':
      return lizard(length, { tail: o.tail ?? 0.5, girth: o.body ?? 0.055, flat: o.crest === 'casque' ? 1.6 : 0.8, head: (o.body ?? 0.055) * 0.92, leg: o.leg ?? 0.12, paint, curl: o.crest === 'casque', casque: o.crest === 'casque' });
    case 'newt':
      return lizard(length, { tail: 0.48, girth: 0.055, flat: 0.8, head: 0.056, leg: 0.1, paint });
    case 'snake': {
      const [a, b, c] = [rgb(base), rgb(second), rgb(belly)];
      // Taches irrégulières : à intervalles réguliers, elles feraient des anneaux.
      return snake(length, { girth: o.body ?? 0.015, paint: (t, up) => flank(c, noise(t * 46, 1, 4) + Math.max(0, up) * 0.12 > 0.6 ? b : a, up, 0.55) });
    }
    case 'frog':
      return frog(length, { base: rgb(base), belly: rgb(belly), mark: rgb(second) }, o.body ?? 1);
    case 'turtle':
      return turtle(length, { shell: base, rim: belly, skin: '#4d4a35', line: second }, o.neck);
    case 'spider':
      return tarantula(length, { body: base, knee: second, fur: belly });
    case 'mantis':
      return mantis(length, { body: base, light: second });
    case 'shrimp':
      return shrimp(length, { body: second, light: base });
    default:
      return BUILDERS[family]?.(length, look) ?? null;
  }
}

/** Géométrie de l'animal, ou `null` si l'espèce n'a pas de silhouette dessinée. */
export function creatureGeometry(speciesId: string, lengthM: number) {
  if (FISH[speciesId]) return fish(lengthM, FISH[speciesId]);
  if (LIZARDS[speciesId]) return lizard(lengthM, LIZARDS[speciesId]);
  if (SNAKES[speciesId]) return snake(lengthM, SNAKES[speciesId]);
  switch (speciesId) {
    case 'axolotl':
      return axolotl(lengthM);
    case 'muskturtle':
      return turtle(lengthM);
    case 'dartfrog':
      return frog(lengthM, { base: rgb('#e8c63a'), belly: rgb('#2f5fa8'), mark: rgb('#1d1d20') });
    case 'treefrog':
      return frog(lengthM, { base: rgb('#6fb06a'), belly: rgb('#e9e4cf'), mark: null });
    case 'tarantula':
      return tarantula(lengthM);
    case 'stickinsect':
      return stickInsect(lengthM, false);
    case 'mantis':
      return mantis(lengthM);
    case 'hamster':
      return hamster(lengthM);
    case 'shrimp':
      return shrimp(lengthM);
    default: {
      const look = lookOf(speciesId);
      return look ? catalogCreature(lengthM, look) : null;
    }
  }
}

export const swims = (speciesId: string) => speciesId in FISH || lookOf(speciesId)?.[0] === 'fish';
