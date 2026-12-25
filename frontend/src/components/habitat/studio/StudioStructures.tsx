'use client';

/**
 * Ce qui n'est pas une cuve : cage, volière, enclos et bassin, avec leur mobilier. Tout est dessiné sur place,
 * en mètres réels ; les barreaux et le grillage s'espacent sur les grandes tailles pour rester lisibles.
 */
import { useLayoutEffect, useMemo, useRef } from 'react';
import { BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedMesh, Object3D, type Texture } from 'three';
import type { Dimensions, HabitatSpecies, SceneItem, Vec3 } from '@/lib/habitat/studio/types';
import { randomFrom } from './geometry';
import { useDisposable, useGroundTexture } from './scene-hooks';

const WOOD = '#9a7a54';
const DARK_WOOD = '#6f5438';
const METAL = '#5d6864';

function Box({ at, size, color, rough = 0.85, metal = 0, opacity, turn }: { at: Vec3; size: Vec3; color: string; rough?: number; metal?: number; opacity?: number; turn?: Vec3 }) {
  return (
    <mesh position={at} rotation={turn} castShadow={opacity === undefined} receiveShadow renderOrder={opacity === undefined ? 0 : 6}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={rough} metalness={metal} transparent={opacity !== undefined} opacity={opacity ?? 1} depthWrite={opacity === undefined} />
    </mesh>
  );
}

/** Mêmes tiges répétées en un seul objet : une cage en compte plusieurs centaines. */
function Bars({ places, radius, length, color }: { places: { at: Vec3; turn?: Vec3 }[]; radius: number; length: number; color: string }) {
  const mesh = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const node = mesh.current;
    if (!node) return;
    const probe = new Object3D();
    places.forEach(({ at, turn }, i) => {
      probe.position.set(...at);
      probe.rotation.set(...(turn ?? [0, 0, 0]));
      probe.updateMatrix();
      node.setMatrixAt(i, probe.matrix);
    });
    node.instanceMatrix.needsUpdate = true;
  }, [places]);
  return (
    <instancedMesh key={`${places.length}:${length}`} ref={mesh} args={[undefined, undefined, places.length]} frustumCulled={false}>
      <cylinderGeometry args={[radius, radius, length, 6]} />
      <meshStandardMaterial color={color} roughness={0.4} metalness={0.55} />
    </instancedMesh>
  );
}

/** Grillage : un quadrillage de traits fins sur un rectangle, dans le plan xy. */
function meshLines(w: number, h: number, step: number) {
  const points: number[] = [];
  const nx = Math.max(2, Math.round(w / step));
  const ny = Math.max(2, Math.round(h / step));
  for (let i = 0; i <= nx; i += 1) points.push((i / nx - 0.5) * w, -h / 2, 0, (i / nx - 0.5) * w, h / 2, 0);
  for (let j = 0; j <= ny; j += 1) points.push(-w / 2, (j / ny - 0.5) * h, 0, w / 2, (j / ny - 0.5) * h, 0);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  return geometry;
}
function Netting({ w, h, step, at, turn, opacity = 0.42 }: { w: number; h: number; step: number; at: Vec3; turn?: Vec3; opacity?: number }) {
  const geometry = useDisposable(() => meshLines(w, h, step), `net:${w}x${h}:${step}`);
  return geometry ? (
    <lineSegments geometry={geometry} position={at} rotation={turn} renderOrder={7}>
      <lineBasicMaterial color="#59645f" transparent opacity={opacity} depthWrite={false} />
    </lineSegments>
  ) : null;
}

/** Sol plat texturé, dont le motif s'agrandit avec la surface pour ne pas se répéter à l'infini. */
function Floor({ w, z, y, texture, color, grain = 0.5 }: { w: number; z: number; y: number; texture: Texture | null; color: string; grain?: number }) {
  const geometry = useDisposable(() => {
    const cell = Math.max(grain, Math.max(w, z) / 9);
    const next = new BufferGeometry();
    next.setAttribute('position', new BufferAttribute(new Float32Array([-w / 2, 0, -z / 2, -w / 2, 0, z / 2, w / 2, 0, z / 2, w / 2, 0, -z / 2]), 3));
    next.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    next.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 0, z / cell, w / cell, z / cell, w / cell, 0]), 2));
    next.setIndex([0, 1, 2, 0, 2, 3]);
    return next;
  }, `floor:${w}x${z}:${grain}`);
  return geometry ? (
    <mesh geometry={geometry} position={[0, y, 0]} receiveShadow>
      <meshStandardMaterial key={texture ? 'textured' : 'plain'} map={texture} color={color} roughness={0.97} />
    </mesh>
  ) : null;
}

/** Touffes d'herbe dispersées, plus grandes et plus espacées sur un pré que sur un petit parc. */
function Grass({ w, z, seed }: { w: number; z: number; seed: number }) {
  const mesh = useRef<InstancedMesh>(null);
  const count = 700;
  const side = Math.max(w, z);
  const blade = useDisposable(() => {
    const next = new BufferGeometry();
    const positions: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2;
      const [x, d] = [Math.cos(a), Math.sin(a)];
      positions.push(-d * 0.09, 0, x * 0.09, d * 0.09, 0, -x * 0.09, x * 0.5, 0.8 + (i % 2) * 0.25, d * 0.5);
    }
    next.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    // Éclairées comme le sol : de face, les brins prendraient un reflet blanc.
    next.setAttribute('normal', new BufferAttribute(new Float32Array(Array.from({ length: positions.length / 3 }, () => [0, 1, 0]).flat()), 3));
    return next;
  }, 'grass');
  useLayoutEffect(() => {
    const node = mesh.current;
    if (!node) return;
    const r = randomFrom(seed);
    const probe = new Object3D();
    const color = new Color();
    for (let i = 0; i < count; i += 1) {
      const size = (0.035 + r() * 0.05) * (1 + side * 0.09);
      probe.position.set((r() - 0.5) * w * 0.98, 0, (r() - 0.5) * z * 0.98);
      probe.rotation.set(0, r() * 6.3, 0);
      probe.scale.set(size * 0.8, size, size * 0.8);
      probe.updateMatrix();
      node.setMatrixAt(i, probe.matrix);
      node.setColorAt(i, color.setHSL(0.21 + r() * 0.05, 0.55 + r() * 0.12, 0.09 + r() * 0.08));
    }
    node.instanceMatrix.needsUpdate = true;
    if (node.instanceColor) node.instanceColor.needsUpdate = true;
  }, [w, z, side, seed, blade]);
  return blade ? (
    <instancedMesh ref={mesh} args={[blade, undefined, count]} receiveShadow frustumCulled={false}>
      <meshStandardMaterial side={DoubleSide} roughness={1} envMapIntensity={0.4} />
    </instancedMesh>
  ) : null;
}

const steps = (from: number, to: number, step: number) => {
  const n = Math.max(1, Math.round((to - from) / step));
  return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
};

/** Cage : bac et barreaux. Les parois du bac laissent voir la litière. */
function Cage({ w, h, z, bird }: { w: number; h: number; z: number; bird: boolean }) {
  const texture = useGroundTexture('sand');
  const tray = bird ? Math.min(0.05, h * 0.08) : Math.min(0.16, h * 0.24);
  const gap = Math.max(bird ? 0.022 : 0.026, (w + z) / 90);
  const radius = Math.max(0.0012, gap * 0.055);
  const frame = Math.max(0.006, Math.min(w, h, z) * 0.018);
  const top = h - tray;
  const mid = tray + top / 2;
  const { sides, roof } = useMemo(() => {
    const standing: { at: Vec3; turn?: Vec3 }[] = [];
    for (const x of steps(-w / 2, w / 2, gap)) for (const pz of [-z / 2, z / 2]) standing.push({ at: [x, mid, pz] });
    for (const pz of steps(-z / 2, z / 2, gap)) for (const x of [-w / 2, w / 2]) standing.push({ at: [x, mid, pz] });
    return { sides: standing, roof: steps(-w / 2, w / 2, gap).map((x) => ({ at: [x, h, 0] as Vec3, turn: [Math.PI / 2, 0, 0] as Vec3 })) };
  }, [w, h, z, gap, mid]);
  const across = steps(tray, h, Math.max(0.16, h / 5));
  const wall = Math.max(0.004, frame * 0.6);
  return (
    <group>
      <Box at={[0, -0.012, 0]} size={[w + 0.02, 0.024, z + 0.02]} color="#40504a" rough={0.6} />
      <Floor w={w - 0.006} z={z - 0.006} y={0.002} texture={texture} color={bird ? '#e9dfc6' : '#ecdcb8'} grain={0.3} />
      <Box at={[0, tray / 2, -z / 2]} size={[w, tray, wall]} color="#4d6158" rough={0.5} />
      <Box at={[0, tray / 2, z / 2]} size={[w, tray, wall]} color="#6f877d" rough={0.4} opacity={0.3} />
      {[-1, 1].map((side) => (
        <Box key={side} at={[(side * w) / 2, tray / 2, 0]} size={[wall, tray, z]} color="#6f877d" rough={0.4} opacity={0.42} />
      ))}
      <Bars places={sides} radius={radius} length={top} color={METAL} />
      <Bars places={roof} radius={radius} length={z} color={METAL} />
      {across.map((y) => (
        <group key={y}>
          {[-1, 1].map((side) => (
            <group key={side}>
              <Box at={[0, y, (side * z) / 2]} size={[w + frame, y === h || y === tray ? frame : radius * 2.4, y === h || y === tray ? frame : radius * 2.4]} color={METAL} rough={0.4} metal={0.5} />
              <Box at={[(side * w) / 2, y, 0]} size={[y === h || y === tray ? frame : radius * 2.4, y === h || y === tray ? frame : radius * 2.4, z]} color={METAL} rough={0.4} metal={0.5} />
            </group>
          ))}
        </group>
      ))}
      {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => <Box key={`${sx}${sz}`} at={[(sx * w) / 2, h / 2, (sz * z) / 2]} size={[frame, h, frame]} color={METAL} rough={0.4} metal={0.5} />))}
    </group>
  );
}

/** Volière : montants de bois, grillage, toit plein au-dessus de l'abri. */
function Aviary({ w, h, z, outdoor }: { w: number; h: number; z: number; outdoor: boolean }) {
  const texture = useGroundTexture(outdoor ? 'forest' : 'sand');
  const post = Math.min(0.09, Math.max(0.03, Math.min(w, h, z) * 0.03));
  const step = Math.max(0.045, (w + z) / 90);
  const columns = steps(-w / 2, w / 2, Math.max(1.2, w / 6));
  return (
    <group>
      <Box at={[0, -0.04, 0]} size={[w + 0.12, 0.08, z + 0.12]} color="#8f8b80" rough={0.95} />
      <Floor w={w} z={z} y={0.002} texture={texture} color={outdoor ? '#a9a578' : '#dccba6'} grain={0.8} />
      {outdoor ? <Grass w={w} z={z} seed={11} /> : null}
      {columns.flatMap((x) => [-1, 1].map((side) => <Box key={`${x}${side}`} at={[x, h / 2, (side * z) / 2]} size={[post, h, post]} color={WOOD} />))}
      {[post / 2, h].flatMap((y) => [
        ...[-1, 1].map((side) => <Box key={`x${y}${side}`} at={[0, y, (side * z) / 2]} size={[w + post, post, post]} color={WOOD} />),
        ...[-1, 1].map((side) => <Box key={`z${y}${side}`} at={[(side * w) / 2, y, 0]} size={[post, post, z]} color={WOOD} />),
      ])}
      <Netting w={w} h={h} step={step} at={[0, h / 2, -z / 2]} />
      <Netting w={w} h={h} step={step} at={[0, h / 2, z / 2]} opacity={0.26} />
      {[-1, 1].map((side) => (
        <Netting key={side} w={z} h={h} step={step} at={[(side * w) / 2, h / 2, 0]} turn={[0, Math.PI / 2, 0]} opacity={0.32} />
      ))}
      <Netting w={w * 0.68} h={z} step={step} at={[w * 0.16, h, 0]} turn={[Math.PI / 2, 0, 0]} opacity={0.3} />
      <Box at={[-w * 0.34, h + post * 0.7, 0]} size={[w * 0.32 + post, post * 0.4, z + post * 2]} color="#6c7a72" rough={0.6} opacity={0.72} />
    </group>
  );
}

/** Enclos : pré clos par des lisses pour les grands animaux, par un grillage pour les petits, bac de bois pour les tortues. */
function Yard({ w, h, z, species }: { w: number; h: number; z: number; species: HabitatSpecies }) {
  const reptile = species.group === 'reptile';
  const texture = useGroundTexture('forest');
  const side = Math.max(w, z);
  const body = (species.adultLengthCm?.max ?? 50) / 100;
  if (reptile) {
    const plank = Math.min(0.035, side * 0.02);
    return (
      <group>
        <Box at={[0, -0.02, 0]} size={[w + plank * 2, 0.04, z + plank * 2]} color={DARK_WOOD} />
        <Floor w={w} z={z} y={0.002} texture={texture} color="#c9a981" grain={0.6} />
        <Box at={[0, h / 2, -z / 2 - plank / 2]} size={[w + plank * 2, h, plank]} color={WOOD} />
        <Box at={[0, h / 2, z / 2 + plank / 2]} size={[w + plank * 2, h, plank]} color="#b99a72" opacity={0.24} />
        {[-1, 1].map((edge) => (
          <Box key={edge} at={[edge * (w / 2 + plank / 2), h / 2, 0]} size={[plank, h, z]} color={WOOD} opacity={0.5} />
        ))}
      </group>
    );
  }
  const rails = body >= 0.9 && species.group === 'mammal';
  const post = rails ? Math.min(0.14, Math.max(0.06, h * 0.07)) : Math.min(0.05, Math.max(0.022, h * 0.035));
  const spacing = Math.max(rails ? 2 : 0.8, side / 12);
  const posts: Vec3[] = [
    ...steps(-w / 2, w / 2, spacing).flatMap((x) => [-1, 1].map((edge) => [x, h / 2, (edge * z) / 2] as Vec3)),
    ...steps(-z / 2, z / 2, spacing).slice(1, -1).flatMap((pz) => [-1, 1].map((edge) => [(edge * w) / 2, h / 2, pz] as Vec3)),
  ];
  const levels = rails ? [0.32, 0.62, 0.94] : [0.97];
  const step = Math.max(0.05, side / 70);
  return (
    <group>
      <Box at={[0, -0.03 - side * 0.002, 0]} size={[w * 1.03 + 0.1, 0.06 + side * 0.004, z * 1.03 + 0.1]} color="#7d6a4e" rough={0.98} />
      <Floor w={w * 1.03 + 0.1} z={z * 1.03 + 0.1} y={0.003} texture={texture} color="#93a35f" grain={0.8} />
      <Grass w={w} z={z} seed={23} />
      <Bars places={posts.map((at) => ({ at }))} radius={post / 2} length={h} color={rails ? DARK_WOOD : METAL} />
      {levels.map((level) => (
        <group key={level}>
          {[-1, 1].map((edge) => (
            <group key={edge}>
              <Box at={[0, h * level, (edge * z) / 2]} size={[w, post * 0.62, post * 0.4]} color={rails ? WOOD : METAL} />
              <Box at={[(edge * w) / 2, h * level, 0]} size={[post * 0.4, post * 0.62, z]} color={rails ? WOOD : METAL} />
            </group>
          ))}
        </group>
      ))}
      {rails ? null : (
        <>
          <Netting w={w} h={h} step={step} at={[0, h / 2, -z / 2]} />
          <Netting w={w} h={h} step={step} at={[0, h / 2, z / 2]} opacity={0.28} />
          {[-1, 1].map((edge) => (
            <Netting key={edge} w={z} h={h} step={step} at={[(edge * w) / 2, h / 2, 0]} turn={[0, Math.PI / 2, 0]} opacity={0.34} />
          ))}
        </>
      )}
    </group>
  );
}

/** Bassin en coupe : la terre et les pierres autour, la face avant ouverte pour voir sous l'eau. */
function Pond({ w, h, z }: { w: number; h: number; z: number }) {
  const texture = useGroundTexture('forest');
  const bank = Math.max(0.12, Math.min(0.5, Math.max(w, z) * 0.09));
  const stones = useMemo(() => {
    const r = randomFrom(41);
    const place = (x: number, pz: number) => ({ at: [x, h + 0.01, pz] as Vec3, size: [bank * (0.42 + r() * 0.2), bank * (0.2 + r() * 0.12), bank * (0.34 + r() * 0.2)] as Vec3, turn: r() * 3, tone: r() });
    return [
      ...steps(-w / 2, w / 2, bank * 0.85).map((x) => place(x, -z / 2 - bank * 0.3)),
      ...steps(-z / 2, z / 2, bank * 0.85).flatMap((pz) => [-1, 1].map((edge) => place(edge * (w / 2 + bank * 0.3), pz))),
    ];
  }, [w, h, z, bank]);
  const earth = '#6d5a43';
  return (
    <group>
      <Box at={[0, -0.05, 0]} size={[w + bank * 2, 0.1, z + bank]} color={earth} rough={0.98} />
      <Box at={[0, h / 2, -z / 2 - bank / 2]} size={[w + bank * 2, h, bank]} color={earth} rough={0.98} />
      {[-1, 1].map((edge) => (
        <Box key={edge} at={[edge * (w / 2 + bank / 2), h / 2, 0]} size={[bank, h, z]} color={earth} rough={0.98} />
      ))}
      {/* Bâche du fond et des bords. */}
      <Box at={[0, h / 2, -z / 2 + 0.004]} size={[w, h, 0.008]} color="#22302d" />
      {[-1, 1].map((edge) => (
        <Box key={edge} at={[edge * (w / 2 - 0.004), h / 2, 0]} size={[0.008, h, z]} color="#22302d" />
      ))}
      <Box at={[0, 0.006, 0]} size={[w, 0.012, z]} color="#2c3a34" />
      <group position={[0, h, -z / 2 - bank / 2]}>
        <Floor w={w + bank * 2} z={bank} y={0.004} texture={texture} color="#93a35f" grain={0.8} />
      </group>
      {stones.map(({ at, size, turn, tone }, i) => (
        <mesh key={i} position={at} rotation={[0, turn, 0]} scale={size} castShadow receiveShadow>
          <dodecahedronGeometry args={[0.62, 1]} />
          <meshStandardMaterial color={tone > 0.5 ? '#a39d90' : '#8d887c'} roughness={0.95} flatShading />
        </mesh>
      ))}
      <mesh position={[0, h / 2, z / 2]} renderOrder={6}>
        <planeGeometry args={[w, h]} />
        <meshStandardMaterial color="#dfeeea" transparent opacity={0.06} roughness={0.03} depthWrite={false} />
      </mesh>
    </group>
  );
}

export function OpenEnclosure({ species, dimensions: d }: { species: HabitatSpecies; dimensions: Dimensions }) {
  const [w, h, z] = [d.width / 100, d.height / 100, d.depth / 100];
  if (species.layout === 'cage') return <Cage w={w} h={h} z={z} bird={species.group === 'bird'} />;
  if (species.layout === 'aviary') return <Aviary w={w} h={h} z={z} outdoor={species.group === 'bird'} />;
  if (species.layout === 'pond') return <Pond w={w} h={h} z={z} />;
  return <Yard w={w} h={h} z={z} species={species} />;
}

/* ── Mobilier ────────────────────────────────────────────────────────────────────────────────── */

const HAY = ['#d9bf74', '#c9ab5c', '#e4cf8c'];

function Hay({ w, h, z, seed }: { w: number; h: number; z: number; seed: number }) {
  const straws = useMemo(() => {
    const r = randomFrom(seed);
    return Array.from({ length: 46 }, () => ({ at: [(r() - 0.5) * w * 0.86, h * (0.3 + r() * 0.62), (r() - 0.5) * z * 0.8] as Vec3, turn: [r() * 3, r() * 3, r() * 3] as Vec3, color: HAY[Math.floor(r() * 3)] }));
  }, [w, h, z, seed]);
  return (
    <group>
      <mesh position={[0, h * 0.58, 0]} scale={[w * 0.44, h * 0.34, z * 0.4]} castShadow>
        <icosahedronGeometry args={[1, 2]} />
        <meshStandardMaterial color="#cdb062" roughness={1} flatShading />
      </mesh>
      {straws.map(({ at, turn, color }, i) => (
        <mesh key={i} position={at} rotation={turn}>
          <cylinderGeometry args={[Math.min(w, h) * 0.008, Math.min(w, h) * 0.006, w * 0.34, 4]} />
          <meshStandardMaterial color={color} roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

function Tree({ w, h, z, seed }: { w: number; h: number; z: number; seed: number }) {
  const crown = useMemo(() => {
    const r = randomFrom(seed);
    return Array.from({ length: 7 }, (_, i) => ({ at: [(r() - 0.5) * w * 0.5, h * (0.58 + r() * 0.26), (r() - 0.5) * z * 0.5] as Vec3, size: Math.min(w, z) * (0.24 + r() * 0.12), color: i % 2 ? '#5f7f45' : '#718f50' }));
  }, [w, h, z, seed]);
  return (
    <group>
      <mesh position={[0, h * 0.3, 0]} castShadow>
        <cylinderGeometry args={[w * 0.035, w * 0.06, h * 0.6, 9]} />
        <meshStandardMaterial color="#6b543c" roughness={0.95} />
      </mesh>
      {crown.map(({ at, size, color }, i) => (
        <mesh key={i} position={at} castShadow receiveShadow>
          <icosahedronGeometry args={[size, 2]} />
          <meshStandardMaterial color={color} roughness={0.95} flatShading />
        </mesh>
      ))}
    </group>
  );
}

/** Mobilier des cages, volières et enclos ; `null` pour les genres d'une cuve. */
export function OpenDevice({ item, seed }: { item: SceneItem; seed: number }) {
  const [w, h, z] = item.size;
  switch (item.kind) {
    case 'perch':
      return (
        <mesh position={[0, h / 2, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[h / 2, h * 0.44, w, 12]} />
          <meshStandardMaterial color="#8c6b48" roughness={0.95} />
        </mesh>
      );
    case 'swing':
      return (
        <group>
          {[-1, 1].map((side) => (
            <Box key={side} at={[(side * w) / 2, h / 2, 0]} size={[0.003, h, 0.003]} color={METAL} />
          ))}
          <mesh position={[0, 0.008, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.008, 0.008, w * 1.15, 10]} />
            <meshStandardMaterial color="#b28a55" roughness={0.9} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * w * 0.5, h * 0.34, 0]}>
              <sphereGeometry args={[Math.min(0.02, w * 0.12), 12, 9]} />
              <meshStandardMaterial color={side > 0 ? '#c98a4a' : '#6f9a8a'} roughness={0.6} />
            </mesh>
          ))}
        </group>
      );
    case 'shelf':
      return (
        <group>
          <Box at={[0, h / 2, 0]} size={[w, h, z]} color="#c2a172" />
          <Box at={[0, h * 1.3, z / 2]} size={[w, h * 1.4, h * 0.6]} color={WOOD} />
        </group>
      );
    case 'hay_rack':
      return (
        <group>
          {[0, h].map((y) => (
            <Box key={y} at={[0, y + (y ? -0.006 : 0.006), z / 2]} size={[w, 0.012, 0.012]} color={DARK_WOOD} />
          ))}
          {steps(-w / 2, w / 2, w / 7).map((x) => (
            <Box key={x} at={[x, h / 2, z / 2]} size={[Math.max(0.004, w * 0.016), h, Math.max(0.004, w * 0.016)]} color={DARK_WOOD} />
          ))}
          <Hay w={w} h={h} z={z} seed={seed} />
        </group>
      );
    case 'feeder':
      return (
        <group>
          <Box at={[0, h * 0.4, 0]} size={[w, h * 0.12, z]} color="#7d6a52" />
          {[-1, 1].map((side) => (
            <group key={side}>
              <Box at={[0, h * 0.7, (side * z) / 2]} size={[w, h * 0.6, z * 0.06]} color="#927a5c" />
              <Box at={[(side * w) / 2, h * 0.5, 0]} size={[w * 0.04, h, z]} color="#7d6a52" />
            </group>
          ))}
          <mesh position={[0, h * 0.62, 0]} scale={[w * 0.44, h * 0.16, z * 0.4]}>
            <icosahedronGeometry args={[1, 2]} />
            <meshStandardMaterial color="#c79d58" roughness={1} flatShading />
          </mesh>
        </group>
      );
    case 'shelter': {
      const wall = Math.max(0.01, Math.min(w, h, z) * 0.04);
      const rise = h * 0.72;
      return (
        <group>
          <Box at={[0, wall / 2, 0]} size={[w, wall, z]} color="#8d7250" />
          <Box at={[0, rise / 2, -z / 2 + wall / 2]} size={[w, rise, wall]} color="#a98658" />
          {[-1, 1].map((side) => (
            <group key={side}>
              <Box at={[side * (w / 2 - wall / 2), rise / 2, 0]} size={[wall, rise, z]} color="#a98658" />
              <Box at={[side * w * 0.34, rise / 2, z / 2 - wall / 2]} size={[w * 0.32, rise, wall]} color="#b8966a" />
              <Box at={[0, rise + h * 0.12, side * z * 0.27]} size={[w * 1.1, wall, z * 0.64]} turn={[side * 0.42, 0, 0]} color="#5f6f66" rough={0.7} />
            </group>
          ))}
          <Box at={[0, rise * 0.92, z / 2 - wall / 2]} size={[w * 0.4, rise * 0.16, wall]} color="#b8966a" />
        </group>
      );
    }
    case 'tunnel':
      return (
        <mesh position={[0, h / 2, 0]} rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
          <cylinderGeometry args={[h / 2, h / 2, w, 26, 1, true]} />
          <meshStandardMaterial color="#b9936a" roughness={0.9} side={DoubleSide} />
        </mesh>
      );
    case 'toy':
      return (
        <group>
          {[-1, 0, 1].map((k) => (
            <mesh key={k} position={[k * w * 0.18, h * (k === 0 ? 0.72 : 0.28), k * z * 0.08]} rotation={[0.1, k * 0.5, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[h * 0.26, h * 0.24, w * 0.86, 9]} />
              <meshStandardMaterial color={k === 0 ? '#c39a66' : '#a87f50'} roughness={0.95} />
            </mesh>
          ))}
        </group>
      );
    case 'sand_bath':
      return (
        <group>
          {[-1, 1].map((side) => (
            <group key={side}>
              <Box at={[0, h / 2, (side * z) / 2]} size={[w, h, h * 0.12]} color="#94724a" />
              <Box at={[(side * w) / 2, h / 2, 0]} size={[h * 0.12, h, z]} color="#94724a" />
            </group>
          ))}
          <Box at={[0, h * 0.3, 0]} size={[w * 0.98, h * 0.56, z * 0.98]} color="#e8d6ab" rough={1} />
        </group>
      );
    case 'pool':
      return (
        <group>
          <mesh position={[0, h * 0.2, 0]} scale={[w / 2, h * 0.7, z / 2]} receiveShadow>
            <cylinderGeometry args={[1, 1.04, 1, 48]} />
            <meshStandardMaterial color="#8d887c" roughness={0.95} />
          </mesh>
          <mesh position={[0, h * 0.56, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[w / 2, z / 2, 1]}>
            <circleGeometry args={[0.92, 48]} />
            <meshStandardMaterial color="#5d9a9c" roughness={0.05} metalness={0.15} envMapIntensity={1.3} />
          </mesh>
        </group>
      );
    case 'tree':
      return <Tree w={w} h={h} z={z} seed={seed} />;
    case 'climbing_frame':
      return (
        <group>
          <Box at={[-w * 0.27, h * 0.24, 0]} size={[w * 0.44, h * 0.48, z * 0.8]} color="#a3825a" />
          <Box at={[w * 0.2, h * 0.49, 0]} size={[w * 0.44, h * 0.98, z * 0.8]} color={WOOD} />
          <Box at={[w * 0.2, h * 0.99, 0]} size={[w * 0.5, h * 0.05, z]} color={DARK_WOOD} />
          <Box at={[-w * 0.27, h * 0.5, 0]} size={[w * 0.5, h * 0.05, z]} color={DARK_WOOD} />
        </group>
      );
    default:
      return null;
  }
}
