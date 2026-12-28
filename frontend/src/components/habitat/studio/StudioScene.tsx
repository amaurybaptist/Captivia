'use client';

/**
 * La scène 3D de l'atelier. L'appelant fournit les repères déjà traduits. Le canevas est décoratif pour les lecteurs d'écran, qui disposent de la même information
 * dans la liste et le plan coté.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { Minus, Plus } from 'lucide-react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, Line, OrbitControls } from '@react-three/drei';
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Plane,
  Vector3,
  type Group,
} from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { groundHeight, isAquatic, restingSpot } from '@/lib/habitat/studio/layout';
import { isOpenAir } from '@/lib/habitat/studio/sizing';
import type { Sizing } from '@/lib/habitat/studio/sizing';
import type { Dimensions, HabitatSpecies, SceneItem, Vec3 } from '@/lib/habitat/studio/types';
import { OpenDevice, OpenEnclosure } from './StudioStructures';
import { creatureGeometry, swims } from './creatures';
import { addCreaturePose, clearMotion, poseAmount, reptileRoute, reptileRoutePose, birdPerchMotion, birdHopPose, type AnimalMotion } from './creature-motion';
import {
  broadPlant,
  cave,
  climbingBranch,
  corkHide,
  corkPanel,
  driftwood,
  fernPlant,
  floatingPlant,
  hashOf,
  leafLitter,
  mossPatch,
  noise,
  randomFrom,
  ribbonPlant,
  stemPlant,
  stone,
} from './geometry';
import { useDisposable, useGroundTexture } from './scene-hooks';

export interface SceneMarker {
  /** Identifiant de l'élément de la scène. */
  itemId: string;
  number: number;
  /** Nom lu par les lecteurs d'écran et au survol. */
  label: string;
  /** Jeu : repère libre, pour ce qui n'est pas un élément (le sol, la taille, un objet absent). */
  position?: Vec3;
  /** Jeu : choix ou correction, en plus du numéro. */
  state?: MarkerState;
  /** Jeu : relevé de l'appareil, écrit dans le repère lui-même. */
  reading?: string;
  tone?: SceneTag['tone'];
}
/** `due` : une erreur connue que la réparation n'a pas encore atteinte. */
export type MarkerState = 'open' | 'due' | 'picked' | 'found' | 'missed' | 'wrong';
export interface SceneTag {
  id: string;
  text: string;
  position: Vec3;
  tone: 'warm' | 'cool' | 'water' | 'neutral';
}
export type SceneView = 'three-quarter' | 'front' | 'top';

export interface StudioSceneProps {
  species: HabitatSpecies;
  dimensions: Dimensions;
  sizing: Sizing;
  items: SceneItem[];
  markers: SceneMarker[];
  tags: SceneTag[];
  /** Cotes déjà formatées : longueur, profondeur, hauteur. */
  measures: { width: string; depth: string; height: string } | null;
  activeItemId: string | null;
  onSelect: (itemId: string | null) => void;
  /** En consultation sans repères, aucun objet ne capture de clic. Le jeu garde son comportement. */
  selectMeshes?: boolean;
  /** Mode édition : les décors non verrouillés se déplacent en glissant. */
  onMove?: (itemId: string, position: Vec3) => void;
  onDrag?: (dragging: boolean) => void;
  view: { name: SceneView; key: number };
  animate: boolean;
  animals: number;
  /** Reçoit la fonction qui photographie la scène, puis `null` au démontage. */
  onCapture: (capture: (() => Promise<Blob | null>) | null) => void;
  onFailure: () => void;
  /** Jeu : dessine le couvercle ou son absence. Sans valeur, la cuve reste celle de l'atelier. */
  lid?: 'closed' | 'open' | 'airtight' | null;
  /** Jeu : filets d'eau rapides à la sortie du filtre. */
  strongFlow?: boolean;
}

/* ── Matières ────────────────────────────────────────────────────────────────────────────────── */

const clock = { value: 0 };

/** Matière à couleurs de sommets dont les extrémités ondulent (`aSway`), dans l'eau ou l'air. */
function useSwayMaterial(amount: number, options: { roughness?: number; flat?: boolean; wiggle?: number } = {}) {
  const { roughness = 0.75, flat = false, wiggle = 0 } = options;
  const material = useMemo(() => {
    const next = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness, metalness: 0, flatShading: flat });
    next.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = clock;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aSway;\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec4 swayWorld = modelMatrix * vec4(position, 1.0);
          float swayPhase = swayWorld.x * 7.0 + swayWorld.z * 5.0;
          ${
            wiggle > 0
              ? `transformed.z += sin(uTime * 9.0 + modelMatrix[3].x * 9.0 - position.x * ${(5.2 / wiggle).toFixed(2)}) * aSway * ${(wiggle * 0.13).toFixed(5)};`
              : `transformed.x += sin(uTime * 0.9 + swayPhase) * aSway * ${amount.toFixed(4)};
                 transformed.z += cos(uTime * 0.7 + swayPhase) * aSway * ${(amount * 0.6).toFixed(4)};`
          }`,
        );
    };
    next.customProgramCacheKey = () => `sway-${amount}-${wiggle}-${flat}`;
    return next;
  }, [amount, roughness, flat, wiggle]);
  useEffect(() => () => material.dispose(), [material]);
  return material;
}

const round = (n: number) => Math.round(n * 200) / 200;

function Grown({ item, water }: { item: SceneItem; water: boolean }) {
  const [w, h, z] = item.size.map(round) as Vec3;
  const seed = hashOf(item.id) % 9973;
  const size: Vec3 = [w, h, z];
  const geometry = useDisposable(() => {
    switch (item.kind) {
      case 'ribbon_plant':
        return ribbonPlant(size, seed);
      case 'stem_plant':
        return stemPlant(size, seed);
      case 'broad_plant':
        return broadPlant(size, seed);
      case 'fern':
        return fernPlant(size, seed);
      case 'moss':
        return mossPatch(size, seed);
      case 'floating_plant':
        return floatingPlant(size, seed);
      case 'leaf_litter':
        return leafLitter(size, seed);
      case 'driftwood':
        return driftwood(size, seed);
      case 'branch':
        return climbingBranch(size, seed);
      case 'cork_hide':
        return corkHide(size, seed);
      case 'cork_panel':
        return corkPanel(size, seed);
      case 'cave':
        return cave(size, seed);
      case 'live_rock':
      case 'rock':
        return stone(size, seed, item.kind);
      default:
        return null;
    }
  }, `${item.kind}:${item.id}:${size.join('x')}`);
  const material = useSwayMaterial(water ? 0.022 : 0.004, { roughness: 0.86 });
  return geometry ? <mesh geometry={geometry} material={material} castShadow receiveShadow /> : null;
}

/* ── Matériel ────────────────────────────────────────────────────────────────────────────────── */

const DARK = '#20262a';
const STEEL = '#8d969a';

/** Lumière de la lampe : franche sous l'ampoule, éteinte avant le sol. */
const BEAM = {
  vertex: 'varying float vHeight; void main() { vHeight = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragment: 'varying float vHeight; void main() { gl_FragColor = vec4(1.0, 0.74, 0.42, 0.22 * vHeight * vHeight); }',
};

function Device({ item, reach }: { item: SceneItem; reach: number }) {
  const [w, h, z] = item.size;
  switch (item.kind) {
    case 'heater':
      return (
        <group>
          <mesh position={[0, h * 0.45, 0]} castShadow>
            <capsuleGeometry args={[w / 2, h * 0.78, 6, 16]} />
            <meshStandardMaterial color="#c9d6d6" roughness={0.12} metalness={0.1} transparent opacity={0.62} />
          </mesh>
          <mesh position={[0, h * 0.4, 0]}>
            <cylinderGeometry args={[w * 0.22, w * 0.22, h * 0.56, 12]} />
            <meshStandardMaterial color="#b0683f" emissive="#d9602a" emissiveIntensity={0.55} roughness={0.5} />
          </mesh>
          <mesh position={[0, h * 0.94, 0]}>
            <cylinderGeometry args={[w * 0.58, w * 0.55, h * 0.16, 16]} />
            <meshStandardMaterial color={DARK} roughness={0.5} />
          </mesh>
        </group>
      );
    case 'filter':
      return (
        <group>
          <mesh position={[0, h / 2, 0]} castShadow>
            <boxGeometry args={[w, h, z]} />
            <meshStandardMaterial color={DARK} roughness={0.55} />
          </mesh>
          {Array.from({ length: 7 }, (_, i) => (
            <mesh key={i} position={[0, h * (0.1 + i * 0.075), z / 2 + 0.001]}>
              <boxGeometry args={[w * 0.74, h * 0.026, 0.002]} />
              <meshStandardMaterial color="#0c1012" />
            </mesh>
          ))}
          <mesh position={[w * 0.56, h * 0.92, z * 0.2]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.009, 0.009, w * 0.4, 14]} />
            <meshStandardMaterial color="#2f3a3f" roughness={0.4} />
          </mesh>
        </group>
      );
    case 'pump':
      return (
        <group position={[0, h / 2, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[w * 0.42, 20, 14]} />
            <meshStandardMaterial color={DARK} roughness={0.5} />
          </mesh>
          <mesh position={[-w * 0.38, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[w * 0.34, w * 0.4, w * 0.3, 20, 1, true]} />
            <meshStandardMaterial color="#3a464b" roughness={0.5} side={DoubleSide} />
          </mesh>
        </group>
      );
    case 'skimmer':
      return (
        <group>
          <mesh position={[0, h * 0.42, 0]}>
            <cylinderGeometry args={[w * 0.42, w * 0.48, h * 0.76, 22]} />
            <meshStandardMaterial color="#cfe0e4" roughness={0.1} transparent opacity={0.42} />
          </mesh>
          <mesh position={[0, h * 0.89, 0]}>
            <cylinderGeometry args={[w * 0.5, w * 0.5, h * 0.2, 22]} />
            <meshStandardMaterial color="#6d5a3c" roughness={0.3} transparent opacity={0.62} />
          </mesh>
          <mesh position={[0, 0.012, 0]}>
            <cylinderGeometry args={[w * 0.55, w * 0.55, 0.024, 22]} />
            <meshStandardMaterial color={DARK} />
          </mesh>
        </group>
      );
    case 'led':
      return (
        <group>
          <mesh position={[0, h / 2, 0]} castShadow>
            <boxGeometry args={[w, h, z]} />
            <meshStandardMaterial color={STEEL} roughness={0.35} metalness={0.7} />
          </mesh>
          <mesh position={[0, -0.0008, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <planeGeometry args={[w * 0.95, z * 0.6]} />
            <meshBasicMaterial color="#f7fbf2" toneMapped={false} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * w * 0.52, -0.024, 0]}>
              <boxGeometry args={[0.006, 0.062, z * 0.5]} />
              <meshStandardMaterial color={STEEL} metalness={0.7} roughness={0.35} />
            </mesh>
          ))}
        </group>
      );
    case 'uvb':
      return (
        <group>
          <mesh position={[0, h * 0.8, 0]} castShadow>
            <boxGeometry args={[w, h * 0.7, z]} />
            <meshStandardMaterial color="#d9dcd6" roughness={0.35} metalness={0.45} />
          </mesh>
          <mesh position={[0, h * 0.28, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[h * 0.26, h * 0.26, w * 0.94, 14]} />
            <meshBasicMaterial color="#eef1ff" toneMapped={false} />
          </mesh>
        </group>
      );
    case 'lamp':
      return (
        <group>
          <mesh position={[0, h * 0.5, 0]} castShadow>
            <cylinderGeometry args={[w * 0.17, w * 0.5, h * 0.9, 30, 1, true]} />
            <meshStandardMaterial color="#2b3134" roughness={0.4} metalness={0.55} side={DoubleSide} />
          </mesh>
          <mesh position={[0, h * 0.3, 0]}>
            <sphereGeometry args={[w * 0.24, 18, 12]} />
            <meshBasicMaterial color="#ffd79a" toneMapped={false} />
          </mesh>
          {/* Faisceau : montre la zone chauffée, sans prétendre la simuler. */}
          <mesh position={[0, -reach / 2, 0]}>
            <coneGeometry args={[w * 0.95, reach, 34, 1, true]} />
            <shaderMaterial vertexShader={BEAM.vertex} fragmentShader={BEAM.fragment} transparent side={DoubleSide} depthWrite={false} blending={AdditiveBlending} />
          </mesh>
          <pointLight position={[0, -0.02, 0]} color="#ffbe76" intensity={0.55} distance={reach * 2.4} decay={1.6} />
        </group>
      );
    case 'probe':
      return (
        <group position={[0, h / 2, 0]}>
          <mesh castShadow>
            <boxGeometry args={[Math.max(w, 0.02), h, z]} />
            <meshStandardMaterial color="#f2f0e8" roughness={0.5} />
          </mesh>
          <mesh position={[0, h * 0.12, z / 2 + 0.0008]}>
            <planeGeometry args={[Math.max(w, 0.02) * 0.74, h * 0.42]} />
            <meshStandardMaterial color="#55665c" roughness={0.3} />
          </mesh>
        </group>
      );
    case 'mister':
      return (
        <group position={[0, h, 0]}>
          <mesh>
            <cylinderGeometry args={[0.005, 0.009, 0.034, 12]} />
            <meshStandardMaterial color={DARK} />
          </mesh>
          <mesh position={[0, -0.11, 0]}>
            <coneGeometry args={[0.07, 0.2, 22, 1, true]} />
            <meshBasicMaterial color="#d4e6ea" transparent opacity={0.16} side={DoubleSide} depthWrite={false} />
          </mesh>
        </group>
      );
    case 'dish':
      return (
        <group>
          <mesh position={[0, h / 2, 0]} scale={[w / 2, 1, z / 2]} castShadow receiveShadow>
            <cylinderGeometry args={[1, 0.86, h, 34]} />
            <meshStandardMaterial color="#8a7a66" roughness={0.9} />
          </mesh>
          <mesh position={[0, h + 0.0012, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[w / 2, z / 2, 1]}>
            <circleGeometry args={[0.84, 34]} />
            <meshStandardMaterial color="#7fb0b4" roughness={0.06} metalness={0.1} />
          </mesh>
        </group>
      );
    case 'ledge':
      return (
        <group>
          <mesh position={[0, h * 0.2, 0]} castShadow>
            <boxGeometry args={[w, h * 0.35, z]} />
            <meshStandardMaterial color="#6b5138" roughness={0.9} />
          </mesh>
          <mesh position={[0, h * 0.55, 0]}>
            <cylinderGeometry args={[z * 0.3, z * 0.24, h * 0.5, 20]} />
            <meshStandardMaterial color="#e9e2d2" roughness={0.6} />
          </mesh>
        </group>
      );
    case 'platform':
      return (
        <group>
          <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h, z]} />
            <meshStandardMaterial color="#8a6a48" roughness={0.95} />
          </mesh>
          <mesh position={[w * 0.66, -0.045, 0]} rotation={[0, 0, -0.42]} castShadow>
            <boxGeometry args={[w * 0.42, h * 0.6, z * 0.72]} />
            <meshStandardMaterial color="#7a5c3d" roughness={0.95} />
          </mesh>
        </group>
      );
    case 'wheel':
      return (
        <group position={[0, h / 2, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[w / 2, w / 2, z * 0.8, 44, 1, true]} />
            <meshStandardMaterial color="#c4a272" roughness={0.8} side={DoubleSide} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0]} visible={false} />
          <mesh position={[0, 0, -z * 0.55]}>
            <boxGeometry args={[0.018, h, 0.012]} />
            <meshStandardMaterial color="#8f7248" roughness={0.9} />
          </mesh>
        </group>
      );
    case 'nest_box':
      return (
        <group>
          <mesh position={[0, h * 0.44, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h * 0.88, z]} />
            <meshStandardMaterial color="#b48c5c" roughness={0.9} />
          </mesh>
          <mesh position={[0, h * 0.94, 0]} castShadow>
            <boxGeometry args={[w * 1.08, h * 0.1, z * 1.1]} />
            <meshStandardMaterial color="#93703f" roughness={0.9} />
          </mesh>
          <mesh position={[w * 0.2, h * 0.34, z / 2 + 0.001]}>
            <circleGeometry args={[h * 0.24, 26]} />
            <meshStandardMaterial color="#241a10" />
          </mesh>
        </group>
      );
    default:
      return <OpenDevice item={item} seed={hashOf(item.id) % 9973} />;
  }
}

const GROWN = new Set<SceneItem['kind']>(['ribbon_plant', 'stem_plant', 'broad_plant', 'fern', 'moss', 'floating_plant', 'leaf_litter', 'driftwood', 'branch', 'cork_hide', 'cork_panel', 'cave', 'live_rock', 'rock']);

function ItemMesh({ item, water, reach }: { item: SceneItem; water: boolean; reach: number }) {
  if (!GROWN.has(item.kind)) {
    // La roue tourne autour d'un axe horizontal, face à la vitre.
    return item.kind === 'wheel' ? (
      <group position={[0, item.size[1] / 2, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <group position={[0, -item.size[1] / 2, 0]}>
          <Device item={item} reach={reach} />
        </group>
      </group>
    ) : (
      <Device item={item} reach={reach} />
    );
  }
  return <Grown item={item} water={water} />;
}

/* ── Cuve ────────────────────────────────────────────────────────────────────────────────────── */

const SUBSTRATE: Record<string, { texture: 'sand' | 'gravel' | 'forest'; tint: string }> = {
  sand: { texture: 'sand', tint: '#efe3c6' },
  fine_gravel: { texture: 'gravel', tint: '#d9cdb6' },
  aquatic_soil: { texture: 'forest', tint: '#8a7360' },
  topsoil_sand: { texture: 'sand', tint: '#c9a981' },
  coco: { texture: 'forest', tint: '#a07a5a' },
  cypress: { texture: 'forest', tint: '#c39a72' },
  aspen: { texture: 'forest', tint: '#e2c99f' },
  leaf_litter: { texture: 'forest', tint: '#a88763' },
  bioactive: { texture: 'forest', tint: '#8f7358' },
  paper_bedding: { texture: 'sand', tint: '#f4efe4' },
  excavator_clay: { texture: 'sand', tint: '#c08a5f' },
};

/** Sol : dessus bosselé et tranche visible derrière la vitre, avec la vraie épaisseur. */
function groundGeometry(w: number, z: number, height: (pz: number) => number, bump: number) {
  // Deux centimètres par maille, plafonnés sur les grands terrariums.
  const nx = Math.min(180, Math.max(24, Math.round(w / 0.02)));
  const nz = Math.min(120, Math.max(12, Math.round(z / 0.02)));
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  const push = (x: number, y: number, pz: number, u: number, v: number) => {
    positions.push(x, y, pz);
    uvs.push(u, v);
    return positions.length / 3 - 1;
  };
  const top = (i: number, j: number) => {
    const x = (i / nx - 0.5) * w;
    const pz = (j / nz - 0.5) * z;
    return [x, Math.max(0.002, height(pz) + (noise(x * 9, 1, pz * 9) - 0.5) * bump), pz] as const;
  };
  const scale = 1 / 0.42;
  const rows = Array.from({ length: nz + 1 }, (_, j) =>
    Array.from({ length: nx + 1 }, (_, i) => {
      const [x, y, pz] = top(i, j);
      return push(x, y, pz, x * scale, pz * scale);
    }),
  );
  for (let j = 0; j < nz; j += 1) for (let i = 0; i < nx; i += 1) index.push(rows[j][i], rows[j + 1][i], rows[j + 1][i + 1], rows[j][i], rows[j + 1][i + 1], rows[j][i + 1]);
  const skirt = (count: number, at: (k: number) => readonly [number, number, number], along: (p: readonly [number, number, number]) => number, flip: boolean) => {
    let previous: [number, number] | null = null;
    for (let k = 0; k <= count; k += 1) {
      const p = at(k);
      const a = push(p[0], p[1], p[2], along(p) * scale, p[1] * scale);
      const b = push(p[0], 0, p[2], along(p) * scale, 0);
      if (previous) index.push(...(flip ? [previous[0], a, previous[1], a, b, previous[1]] : [previous[0], previous[1], a, a, previous[1], b]));
      previous = [a, b];
    }
  };
  skirt(nx, (k) => top(k, nz), (p) => p[0], false);
  skirt(nx, (k) => top(k, 0), (p) => p[0], true);
  skirt(nz, (k) => top(0, k), (p) => p[2], false);
  skirt(nz, (k) => top(nx, k), (p) => p[2], true);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

const CAUSTICS = {
  vertex: 'varying vec2 vPoint; void main() { vPoint = (modelMatrix * vec4(position, 1.0)).xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(0.0, 0.0012, 0.0), 1.0); }',
  fragment: `varying vec2 vPoint; uniform float uTime; uniform float uStrength;
    float caustic(vec2 p, float t) {
      mat2 m = mat2(-2.0, -1.0, 3.0, -2.0) * 0.4;
      vec3 k = vec3(p, t); float c = 1.0; vec2 q = k.xy;
      for (int i = 0; i < 3; i++) { q = m * q; float n = length(fract(q + t * (0.16 + float(i) * 0.05)) - 0.5); c = min(c, n); }
      return pow(c, 5.0) * 22.0;
    }
    void main() { float c = caustic(vPoint * 5.2, uTime * 0.5); gl_FragColor = vec4(vec3(0.86, 0.98, 0.92), min(0.5, c) * uStrength); }`,
};

function Ground({ species, dimensions: d, sizing }: { species: HabitatSpecies; dimensions: Dimensions; sizing: Sizing }) {
  const w = d.width / 100 - 0.008;
  const z = d.depth / 100 - 0.008;
  const type = species.substrate.types[0];
  const look = SUBSTRATE[type] ?? (isAquatic(species) ? SUBSTRATE.sand : SUBSTRATE.bioactive);
  const texture = useGroundTexture(look.texture);
  const water = isAquatic(species) || species.layout === 'paludarium';
  const geometry = useDisposable(
    () => groundGeometry(w, z, (pz) => groundHeight(sizing, species, d, pz), sizing.substrateCm > 0 ? 0.008 : 0),
    `${species.id}:${d.width}x${d.depth}:${sizing.substrateCm}`,
  );
  const uniforms = useMemo(() => ({ uTime: clock, uStrength: { value: species.layout === 'marine' ? 0.6 : 0.42 } }), [species.layout]);
  if (!geometry) return null;
  if (sizing.substrateCm === 0) return null;
  return (
    <group>
      <mesh geometry={geometry} receiveShadow>
        <meshStandardMaterial key={texture ? 'textured' : 'plain'} map={texture} color={texture ? look.tint : '#a08a6c'} roughness={0.96} side={DoubleSide} />
      </mesh>
      {water ? (
        <mesh geometry={geometry}>
          <shaderMaterial vertexShader={CAUSTICS.vertex} fragmentShader={CAUSTICS.fragment} uniforms={uniforms} transparent depthWrite={false} blending={AdditiveBlending} />
        </mesh>
      ) : null}
    </group>
  );
}

function Water({ dimensions: d, level, marine }: { dimensions: Dimensions; level: number; marine: boolean }) {
  const surface = useRef<Mesh>(null);
  const w = d.width / 100 - 0.01;
  const z = d.depth / 100 - 0.01;
  useFrame(() => {
    const mesh = surface.current;
    if (!mesh) return;
    const position = mesh.geometry.getAttribute('position') as BufferAttribute;
    const t = clock.value;
    for (let i = 0; i < position.count; i += 1) {
      const x = position.getX(i);
      const y = position.getY(i);
      position.setZ(i, Math.sin(x * 15 + t * 1.4) * 0.0016 + Math.sin(y * 21 - t * 1.1 + x * 6) * 0.0013);
    }
    position.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  });
  return (
    <group>
      <mesh position={[0, level / 2, 0]} renderOrder={3}>
        <boxGeometry args={[w, level, z]} />
        <meshStandardMaterial color={marine ? '#2a7fb0' : '#4c9c92'} transparent opacity={marine ? 0.15 : 0.115} depthWrite={false} roughness={0.1} />
      </mesh>
      <mesh ref={surface} position={[0, level, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={4}>
        <planeGeometry args={[w, z, Math.min(48, Math.max(12, Math.round(w / 0.035))), Math.min(30, Math.max(8, Math.round(z / 0.035)))]} />
        <meshStandardMaterial color={marine ? '#a9d9ec' : '#cfeae2'} transparent opacity={0.4} roughness={0.04} metalness={0.15} side={DoubleSide} depthWrite={false} envMapIntensity={1.4} />
      </mesh>
    </group>
  );
}

function Enclosure({ species, dimensions: d, lid }: { species: HabitatSpecies; dimensions: Dimensions; lid?: StudioSceneProps['lid'] }) {
  const w = d.width / 100;
  const h = d.height / 100;
  const z = d.depth / 100;
  const aquatic = isAquatic(species) || species.layout === 'paludarium';
  // Montants proportionnés : fins sur une petite boîte, plus forts sur un grand terrarium.
  const frame = Math.min(aquatic ? 0.006 : 0.014, Math.max(0.003, Math.min(w, h, z) * 0.025));
  const back = species.layout === 'marine' ? '#123049' : aquatic ? '#1d3a3a' : species.layout === 'arboreal' ? '#3d3a2c' : '#5a4a38';
  const pane = <meshStandardMaterial color="#dfeeea" transparent opacity={0.075} roughness={0.03} metalness={0.1} depthWrite={false} envMapIntensity={1.7} />;
  const posts: Vec3[] = [
    [-w / 2, h / 2, -z / 2],
    [w / 2, h / 2, -z / 2],
    [-w / 2, h / 2, z / 2],
    [w / 2, h / 2, z / 2],
  ];
  const rails = [0, h].flatMap((y) => [
    { p: [0, y, z / 2] as Vec3, s: [w + frame, frame, frame] as Vec3 },
    { p: [0, y, -z / 2] as Vec3, s: [w + frame, frame, frame] as Vec3 },
    { p: [-w / 2, y, 0] as Vec3, s: [frame, frame, z] as Vec3 },
    { p: [w / 2, y, 0] as Vec3, s: [frame, frame, z] as Vec3 },
  ]);
  return (
    <group>
      <mesh position={[0, -0.014, 0]} receiveShadow castShadow>
        <boxGeometry args={[w + 0.03, 0.028, z + 0.03]} />
        <meshStandardMaterial color="#2a3532" roughness={0.6} />
      </mesh>
      {/* Fond coloré, visible de face seulement : tourner la cuve ne cache jamais l'intérieur. */}
      <mesh position={[0, h / 2, -z / 2 + 0.003]} receiveShadow>
        <planeGeometry args={[w - 0.004, h - 0.004]} />
        <meshStandardMaterial color={back} roughness={0.95} />
      </mesh>
      {posts.map((p, i) => (
        <mesh key={i} position={p}>
          <boxGeometry args={[frame, h, frame]} />
          <meshStandardMaterial color={aquatic ? '#3b4a48' : '#24292a'} roughness={0.5} />
        </mesh>
      ))}
      {rails.map(({ p, s }, i) => (
        <mesh key={i} position={p}>
          <boxGeometry args={s} />
          <meshStandardMaterial color={aquatic ? '#3b4a48' : '#24292a'} roughness={0.5} />
        </mesh>
      ))}
      <mesh position={[0, h / 2, z / 2]} renderOrder={6}>
        <planeGeometry args={[w, h]} />
        {pane}
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[(side * w) / 2, h / 2, 0]} rotation={[0, (side * Math.PI) / 2, 0]} renderOrder={6}>
          <planeGeometry args={[z, h]} />
          {pane}
        </mesh>
      ))}
      {lid && lid !== 'open' ? <Lid w={w} h={h} z={z} frame={frame} solid={lid === 'airtight'} glazed={aquatic} /> : null}
      {!aquatic && lid !== 'open' && lid !== 'airtight' ? (
        // Grille d'aération au-dessus des terrariums.
        <mesh position={[0, h + 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={7}>
          <planeGeometry args={[w * 0.98, z * 0.98, Math.max(6, Math.round(w / 0.03)), Math.max(4, Math.round(z / 0.03))]} />
          <meshBasicMaterial color="#39423f" wireframe transparent opacity={0.34} depthWrite={false} />
        </mesh>
      ) : null}
    </group>
  );
}

/** Couvercle du jeu : cadre et poignée ; plaque vitrée sur l'eau, plaque pleine quand rien n'aère. */
function Lid({ w, h, z, frame, solid, glazed }: { w: number; h: number; z: number; frame: number; solid: boolean; glazed: boolean }) {
  const edge = Math.max(0.008, frame * 1.4);
  const y = h + edge / 2 + 0.002;
  const knob = Math.min(0.03, w * 0.12);
  return (
    <group>
      {[-1, 1].flatMap((side) => [
        <mesh key={`x${side}`} position={[0, y, (side * (z - edge)) / 2]} castShadow>
          <boxGeometry args={[w, edge, edge]} />
          <meshStandardMaterial color="#2b3534" roughness={0.5} />
        </mesh>,
        <mesh key={`z${side}`} position={[(side * (w - edge)) / 2, y, 0]} castShadow>
          <boxGeometry args={[edge, edge, z]} />
          <meshStandardMaterial color="#2b3534" roughness={0.5} />
        </mesh>,
      ])}
      {solid || glazed ? (
        <mesh position={[0, y, 0]} renderOrder={8}>
          <boxGeometry args={[w - edge, edge * 0.5, z - edge]} />
          <meshStandardMaterial color={solid ? '#77837f' : '#cfe3df'} transparent opacity={solid ? 0.82 : 0.34} roughness={solid ? 0.5 : 0.08} depthWrite={false} />
        </mesh>
      ) : null}
      <mesh position={[0, y + edge * 0.5 + knob * 0.25, z * 0.36]} castShadow>
        <boxGeometry args={[knob * 2, knob * 0.5, knob * 0.5]} />
        <meshStandardMaterial color="#1e2624" roughness={0.45} />
      </mesh>
    </group>
  );
}

const STREAKS = 14;

/** Courant du jeu : des filets d'eau partent du filtre ou de la pompe et traversent la cuve. */
function StrongFlow({ items, dimensions: d, level }: { items: SceneItem[]; dimensions: Dimensions; level: number }) {
  const group = useRef<Group>(null);
  const source = items.find((item) => item.kind === 'filter') ?? items.find((item) => item.kind === 'pump');
  const w = d.width / 100;
  const z = d.depth / 100;
  const paths = useMemo(() => {
    const r = randomFrom(97);
    return Array.from({ length: STREAKS }, () => ({ y: 0.86 - r() * 0.5, z: (r() - 0.5) * 0.7, phase: r(), length: 0.1 + r() * 0.12 }));
  }, []);
  const from = source?.position[0] ?? -w / 2;
  const way = from < 0 ? 1 : -1;
  useFrame(() => {
    group.current?.children.forEach((node, i) => {
      const { y, z: offset, phase, length } = paths[i];
      const t = (phase + clock.value * 0.55) % 1;
      const run = w * (0.86 - length);
      // Le jet s'élargit et retombe en s'éloignant de la sortie.
      node.position.set(from + way * (w * (0.06 + length / 2) + run * t), level * (y - t * t * 0.16), (source?.position[2] ?? 0) * (1 - t) + offset * z * t);
    });
  });
  return (
    <group ref={group}>
      {paths.map(({ length }, i) => (
        <mesh key={i} rotation={[0, 0, Math.PI / 2]} renderOrder={5}>
          <capsuleGeometry args={[0.0022, w * length, 3, 6]} />
          <meshBasicMaterial color="#f2fbf8" transparent opacity={0.62} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/* ── Animaux ─────────────────────────────────────────────────────────────────────────────────── */

function Fish({ geometry, length, index, dimensions: d, floor, level, animate, shy }: { geometry: BufferGeometry; length: number; index: number; dimensions: Dimensions; floor: number; level: number; animate: boolean; shy: boolean }) {
  const mesh = useRef<Mesh>(null);
  const material = useSwayMaterial(0, { roughness: 0.42, wiggle: animate ? length : 0 });
  const path = useMemo(() => {
    const r = randomFrom(index * 37 + 11);
    const band = Math.max(0.02, level - floor - length * 0.7);
    return {
      rx: Math.max(0.01, (d.width / 200 - length * 0.65) * (0.45 + r() * 0.5)),
      rz: Math.max(0.005, (d.depth / 200 - length * 0.4) * (0.3 + r() * 0.5)),
      y: shy ? floor + length * 0.17 : floor + length * 0.35 + band * (0.25 + r() * 0.65),
      speed: (0.1 + r() * 0.07) * (r() > 0.5 ? 1 : -1),
      phase: r() * Math.PI * 2,
      bob: shy ? 0.001 : 0.012 + r() * 0.012,
    };
  }, [d.width, d.depth, floor, level, length, index, shy]);
  useFrame(() => {
    const node = mesh.current;
    if (!node) return;
    const a = path.phase + (animate ? clock.value * path.speed : 0);
    node.position.set(Math.cos(a) * path.rx, path.y + Math.sin(a * 3.1) * path.bob, Math.sin(a * 2) * path.rz * 0.7);
    const dx = -Math.sin(a) * path.rx * Math.sign(path.speed);
    const dz = Math.cos(a * 2) * 2 * path.rz * 0.7 * Math.sign(path.speed);
    node.rotation.y = Math.atan2(-dz, dx);
  });
  return <mesh ref={mesh} geometry={geometry} material={material} castShadow />;
}

/** Local movement only: no traversing furniture or jumping away from perches. */
function MovingCreature({ geometry, material, spot, dimensions, items, index, kind, animate, solitary, others }: { geometry: BufferGeometry; material: MeshStandardMaterial; spot: { position: Vec3; rotation: Vec3 }; dimensions: Dimensions; items: SceneItem[]; index: number; kind: AnimalMotion; animate: boolean; solitary: boolean; others: { position: Vec3; rotation: Vec3 }[] }) {
  const mesh = useRef<Mesh>(null);
  const clearance = useMemo(() => clearMotion(geometry, spot, dimensions, items, kind), [geometry, spot, dimensions, items, kind]);
  const route = useMemo(() => kind === 'reptile' && solitary ? reptileRoute(geometry, spot, dimensions, items) : null, [geometry, spot, dimensions, items, kind, solitary]);
  const perch = useMemo(() => kind === 'bird' ? birdPerchMotion(geometry, spot, dimensions, items, others) : null, [geometry, spot, dimensions, items, kind, others]);
  const motionTime = useRef(0);
  useFrame((_, delta) => {
    const node = mesh.current;
    if (!node || !animate) return;
    motionTime.current += Math.min(delta, 0.5);
    const time = motionTime.current;
    const phase = time * (kind === 'bird' ? 1.3 : 0.55) + index * 2.13;
    const move = solitary ? Math.sin(phase) : 0;
    const stride = solitary ? (1 - Math.cos(phase * 2)) / 2 : 0;
    if (route) {
      const { x, z, yaw } = reptileRoutePose(route, time);
      node.position.set(x, spot.position[1], z);
      node.rotation.set(0, yaw, 0);
    } else if (perch) {
      const hop = birdHopPose(perch, time, index);
      node.position.set(spot.position[0] + hop.x, spot.position[1] + hop.y, spot.position[2] + hop.z);
    } else {
      node.position.set(spot.position[0] + clearance.x * move, spot.position[1] + clearance.hop * stride, spot.position[2] + clearance.z * move);
    }
    if (node.morphTargetInfluences) node.morphTargetInfluences[0] = poseAmount(time, index, kind);
  });
  return <mesh ref={mesh} args={[geometry, material]} position={spot.position} rotation={spot.rotation} castShadow receiveShadow />;
}

function Creatures({ species, dimensions: d, sizing, items, count, animate }: { species: HabitatSpecies; dimensions: Dimensions; sizing: Sizing; items: SceneItem[]; count: number; animate: boolean }) {
  const adult = species.adultLengthCm;
  const length = adult ? (adult.min + adult.max) / 200 : 0;
  const kind = species.group === 'bird' || species.group === 'reptile' ? species.group : null;
  const geometry = useDisposable(() => {
    const drawn = length > 0 ? creatureGeometry(species.id, length) : null;
    return drawn && kind ? addCreaturePose(drawn, kind) : drawn;
  }, `${species.id}:${length}:${kind}`);
  const material = useSwayMaterial(kind ? 0 : 0.004, { roughness: 0.62 });
  if (!geometry || count < 1) return null;
  const level = (sizing.waterLevelCm ?? d.height) / 100;
  if (swims(species.id)) {
    const floor = groundHeight(sizing, species, d, 0);
    return (
      <group>
        {Array.from({ length: Math.min(count, 14) }, (_, i) => (
          <Fish key={i} index={i} geometry={geometry} length={length} dimensions={d} floor={floor} level={level} animate={animate} shy={/^(corydoras|ancistrus|hypostomus|panaque|otocinclus)/.test(species.id)} />
        ))}
      </group>
    );
  }
  // Animal posé : près de son point chaud, sur sa plateforme, sa branche ou au centre dégagé.
  const w = d.width / 100;
  const z = d.depth / 100;
  const spots = Array.from({ length: Math.min(count, isOpenAir(species) ? 12 : 6) }, (_, i): { position: Vec3; rotation: Vec3 } | null => {
    const spot = restingSpot(species, d, sizing, items, i);
    if (spot || isOpenAir(species)) return spot;
    const r = randomFrom(i * 53 + 5);
    const pz = (r() - 0.3) * z * 0.6;
    const px = (r() - 0.5) * w * 0.7;
    return { position: [px, groundHeight(sizing, species, d, pz) + 0.002, pz], rotation: [0, r() * 6, 0] };
  }).filter((spot) => spot !== null);
  return (
    <group>
      {spots.map((spot, i) => (
        kind ? <MovingCreature key={i} geometry={geometry} material={material} spot={spot} dimensions={d} items={items} index={i} kind={kind} animate={animate} solitary={spots.length === 1} others={spots.filter((_, n) => n !== i)} /> : <mesh key={i} geometry={geometry} material={material} position={spot.position} rotation={spot.rotation} castShadow receiveShadow />
      ))}
    </group>
  );
}

/* ── Repères ─────────────────────────────────────────────────────────────────────────────────── */

interface Point {
  key: string;
  position: Vec3;
  /** Texte dont dépend la largeur du repère. */
  text?: string;
}

/** Traits de cote autour de la cuve, et position de leur valeur. */
function measureLines(d: Dimensions): Record<'width' | 'depth' | 'height', { from: Vec3; to: Vec3; at: Vec3 }> {
  const w = d.width / 100;
  const h = d.height / 100;
  const z = d.depth / 100;
  const gap = 0.03 + Math.max(w, z) * 0.025;
  return {
    width: { from: [-w / 2, 0, z / 2 + gap], to: [w / 2, 0, z / 2 + gap], at: [w * 0.12, 0, z / 2 + gap] },
    depth: { from: [w / 2 + gap, 0, z / 2], to: [w / 2 + gap, 0, -z / 2], at: [w / 2 + gap, 0, 0] },
    height: { from: [-w / 2 - gap, 0, z / 2], to: [-w / 2 - gap, h, z / 2], at: [-w / 2 - gap, h * 0.5, z / 2] },
  };
}

const EDGE = 6;
/** Place des boutons posés en haut de la scène, et largeur sous laquelle ils occupent toute la ligne. */
const CONTROLS = { width: 108, height: 60 };
const PHONE = 600;

const show = (node: HTMLElement, visible: boolean) => {
  node.style.visibility = visible ? 'visible' : 'hidden';
};

/**
 * Place les repères HTML sur la scène, à chaque image dessinée. Ils restent de vrais boutons dans la
 * page (clavier, lecteurs d'écran, thème) et s'écartent les uns des autres quand ils se recouvrent.
 */
function Projector({ points, layer }: { points: Point[]; layer: RefObject<HTMLDivElement | null> }) {
  const invalidate = useThree((state) => state.invalidate);
  const boxes = useRef<{ node: HTMLElement; point: Vector3; w: number; h: number }[]>([]);
  const signature = points.map((point) => `${point.key}${point.text ?? ''}@${point.position.map((n) => n.toFixed(3)).join()}`).join('|');
  useEffect(() => {
    const nodes = new Map([...(layer.current?.querySelectorAll<HTMLElement>('[data-point]') ?? [])].map((node) => [node.dataset.point, node]));
    boxes.current = points.flatMap(({ key, position }) => {
      const node = nodes.get(key);
      return node ? [{ node, point: new Vector3(...position), w: node.offsetWidth, h: node.offsetHeight }] : [];
    });
    invalidate();
    // `signature` résume `points`, reconstruit à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, layer, invalidate]);
  const projected = useMemo(() => new Vector3(), []);
  useFrame(({ camera, size }) => {
    const list: ((typeof boxes.current)[number] & { x: number; y: number })[] = [];
    for (const box of boxes.current) {
      projected.copy(box.point).project(camera);
      const x = ((projected.x + 1) / 2) * size.width;
      const y = ((1 - projected.y) / 2) * size.height;
      const away = projected.z > 1 || x < -24 || y < -24 || x > size.width + 24 || y > size.height + 24;
      show(box.node, !away);
      // Un repère sorti de l'image ne pousse pas ceux qu'on voit.
      if (!away) list.push({ ...box, x, y });
    }
    const phone = size.width < PHONE;
    // Une colonne serrée contre un bord met plusieurs tours à se détendre ; sinon un ou deux suffisent.
    let crowded = true;
    for (let pass = 0; crowded && pass < 80; pass += 1) {
      crowded = false;
      for (let i = 0; i < list.length; i += 1) {
        for (let j = i + 1; j < list.length; j += 1) {
          const a = list[i];
          const b = list[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const px = (a.w + b.w) / 2 + 3 - Math.abs(dx);
          const py = (a.h + b.h) / 2 + 3 - Math.abs(dy);
          if (px <= 0 || py <= 0) continue;
          crowded ||= px > 0.5 && py > 0.5;
          if (px < py) {
            const push = (px / 2) * (dx < 0 ? -1 : 1);
            a.x -= push;
            b.x += push;
          } else {
            const push = (py / 2) * (dy < 0 ? -1 : 1);
            a.y -= push;
            b.y += push;
          }
        }
      }
      for (const box of list) {
        box.x = Math.min(size.width - box.w / 2 - EDGE, Math.max(box.w / 2 + EDGE, box.x));
        // Sous les commandes posées en haut : toute la largeur sur téléphone, le coin du zoom ailleurs.
        const top = phone || box.x - box.w / 2 < CONTROLS.width ? CONTROLS.height : EDGE;
        box.y = Math.min(size.height - box.h / 2 - EDGE, Math.max(box.h / 2 + top, box.y));
      }
    }
    for (const box of list) box.node.style.transform = `translate(${(box.x - box.w / 2).toFixed(1)}px, ${(box.y - box.h / 2).toFixed(1)}px)`;
  });
  return null;
}

/* ── Caméra, temps et capture ────────────────────────────────────────────────────────────────── */

const DIRECTIONS: Record<SceneView, Vector3> = {
  'three-quarter': new Vector3(-0.52, 0.36, 1),
  front: new Vector3(0, 0.09, 1),
  top: new Vector3(0, 1, 0.32),
};

/** Au plus près : un peu moins du tiers de la distance qui montre la cuve entière. */
const CLOSEST = 0.3;
/** Multiplie la distance à la cuve, vers le point visé (−1 à 1 dans l'image). Faux : déjà au bout. */
type Zoomer = (factor: number, at?: { x: number; y: number }) => boolean;

/** Recadre la cuve entière quand sa taille ou la fenêtre change, en gardant l'angle choisi. */
function Framing({ species, dimensions: d, sizing, items, view, controls, zoomerRef }: Pick<StudioSceneProps, 'species' | 'dimensions' | 'sizing' | 'items' | 'view'> & { controls: RefObject<OrbitControlsImpl | null>; zoomerRef: RefObject<Zoomer | null> }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const { width, height } = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);
  const w = d.width / 100;
  const h = d.height / 100;
  const z = d.depth / 100;
  const get = useThree((state) => state.get);
  const yard = species.layout === 'enclosure';
  const body = (species.adultLengthCm?.max ?? 20) / 100;
  const corners = useMemo(() => {
    // Les bords de terre d'un bassin, et un cheval plus haut que sa clôture, font aussi partie de l'image.
    const m = 0.03 + Math.max(w, z) * (species.layout === 'pond' ? 0.1 : 0.03);
    const top = Math.max(h + Math.min(0.15, h * 0.32), yard && species.group !== 'reptile' ? body * 1.25 : 0);
    // Le matériel posé au-dessus (lampe, rampe) fait partie de l'image.
    return [-1, 1].flatMap((sx) => [-1, 1].flatMap((sz) => [-0.03, top].map((y) => new Vector3(sx * (w / 2 + m), y, sz * (z / 2 + m)))));
  }, [w, h, z, body, yard, species.layout, species.group]);
  /** Le premier animal d'un pré où il ne serait qu'un point, vu d'ensemble. */
  const herd = useMemo(() => (yard && Math.max(w, z) > body * 14 ? (restingSpot(species, d, sizing, items)?.position ?? null) : null), [yard, w, z, body, species, d, sizing, items]);
  /** Distance et centre qui font tenir la cuve dans l'image, vue depuis `direction`. */
  const fitFrom = useCallback(
    (direction: Vector3) => {
      const probe = new PerspectiveCamera(camera.fov, width / Math.max(1, height), 0.01, 2000);
      const target = new Vector3(0, h * 0.5, 0);
      let distance = Math.hypot(w, h, z) * 2.4;
      // Sur un téléphone, les commandes du haut prennent une ligne : la cuve se cadre dessous.
      const ceiling = width < PHONE ? 1 - (2 * CONTROLS.height) / Math.max(200, height) : 0.93;
      const middle = (ceiling - 0.93) / 2;
      const point = new Vector3();
      for (let pass = 0; pass < 30; pass += 1) {
        probe.position.copy(target).addScaledVector(direction, distance);
        probe.lookAt(target);
        probe.updateMatrixWorld();
        let [left, right, bottom, top] = [Infinity, -Infinity, Infinity, -Infinity];
        for (const corner of corners) {
          point.copy(corner).project(probe);
          left = Math.min(left, point.x);
          right = Math.max(right, point.x);
          bottom = Math.min(bottom, point.y);
          top = Math.max(top, point.y);
        }
        const half = Math.tan((camera.fov * Math.PI) / 360) * distance;
        target.addScaledVector(new Vector3().setFromMatrixColumn(probe.matrixWorld, 0), ((left + right) / 2) * half * probe.aspect);
        target.addScaledVector(new Vector3().setFromMatrixColumn(probe.matrixWorld, 1), ((bottom + top) / 2 - middle) * half);
        // À moitié seulement : sur un enclos large et plat, corriger d'un coup fait osciller sans jamais se poser.
        distance *= Math.max((right - left) / 2 / 0.92, (top - bottom) / (ceiling + 0.93)) ** 0.5;
      }
      return { target, distance };
    },
    [camera.fov, corners, width, height, w, h, z],
  );
  const last = useRef(-1);
  useEffect(() => {
    const reset = last.current !== view.key;
    last.current = view.key;
    const direction = reset ? DIRECTIONS[view.name].clone().normalize() : camera.position.clone().sub(controls.current?.target ?? new Vector3(0, h / 2, 0)).normalize();
    const whole = fitFrom(direction);
    // Un pré où l'animal ne serait qu'un point s'ouvre sur lui ; éloigner montre tout l'enclos.
    const near = reset && view.name === 'three-quarter' ? herd : null;
    const target = near ? new Vector3(near[0], body * 0.4, near[2]) : whole.target;
    const distance = near ? Math.min(whole.distance, body * 12) : whole.distance;
    // Le plan proche et le plan lointain suivent la taille : d'une boîte de mante à un pré d'un hectare.
    const lens = get().camera as PerspectiveCamera;
    lens.near = Math.max(0.01, distance * 0.02);
    lens.far = Math.max(40, whole.distance * 4);
    lens.updateProjectionMatrix();
    camera.position.copy(target).addScaledVector(direction, distance);
    controls.current?.target.copy(target);
    controls.current?.update();
    invalidate();
  }, [body, camera, controls, fitFrom, get, h, herd, invalidate, view]);

  // Rapprocher garde sous le doigt ou le curseur ce qu'on y regardait ; éloigner ramène à la cuve entière, jamais plus loin.
  useEffect(() => {
    zoomerRef.current = (factor, at) => {
      const target = controls.current?.target;
      if (!target) return false;
      const offset = camera.position.clone().sub(target);
      const distance = offset.length();
      const direction = offset.normalize();
      const whole = fitFrom(direction);
      // Un grand enclos se parcourt de plus près : on s'arrête à portée de l'animal, pas au tiers du pré.
      const closest = Math.min(CLOSEST, 1.6 / Math.max(w, z));
      if (factor > 1 && distance > whole.distance * 0.998) return false;
      const next = Math.min(whole.distance, Math.max(whole.distance * closest, distance * factor));
      if (Math.abs(next - distance) < distance * 0.002) return false;
      if (next > distance) target.lerp(whole.target, Math.min(1, (next - distance) / Math.max(1e-6, whole.distance - distance)));
      else if (at) {
        const half = Math.tan((camera.fov * Math.PI) / 360) * distance * (1 - next / distance);
        target.addScaledVector(new Vector3().setFromMatrixColumn(camera.matrixWorld, 0), at.x * half * camera.aspect);
        target.addScaledVector(new Vector3().setFromMatrixColumn(camera.matrixWorld, 1), at.y * half);
        target.clamp(new Vector3(-w / 2, 0, -z / 2), new Vector3(w / 2, h, z / 2));
      }
      camera.position.copy(target).addScaledVector(direction, next);
      controls.current?.update();
      camera.updateMatrixWorld();
      invalidate();
      return true;
    };
    return () => {
      zoomerRef.current = null;
    };
  }, [camera, controls, fitFrom, h, invalidate, w, z, zoomerRef]);
  return null;
}

function Time({ animate }: { animate: boolean }) {
  useFrame((_, delta) => {
    if (animate) clock.value += Math.min(delta, 0.05);
  });
  return null;
}

function Capture({ onCapture }: { onCapture: StudioSceneProps['onCapture'] }) {
  const { gl, scene, camera, invalidate } = useThree();
  useEffect(() => {
    onCapture(
      () =>
        new Promise((resolve) => {
          gl.render(scene, camera);
          gl.domElement.toBlob((blob) => {
            invalidate();
            resolve(blob);
          }, 'image/png');
        }),
    );
    return () => onCapture(null);
  }, [onCapture, gl, scene, camera, invalidate]);
  return null;
}

/* ── Scène ───────────────────────────────────────────────────────────────────────────────────── */

function Movable({ item, selected, onSelect, onMove, onDrag, children }: { item: SceneItem; selected: boolean; onSelect?: () => void; onMove?: StudioSceneProps['onMove']; onDrag: (dragging: boolean) => void; children: ReactNode }) {
  const grab = useRef<{ plane: Plane; offset: Vector3 } | null>(null);
  const editable = Boolean(onMove) && !item.locked;
  const down = (event: ThreeEvent<PointerEvent>) => {
    if (!editable) return;
    event.stopPropagation();
    const plane = new Plane(new Vector3(0, 1, 0), -item.position[1]);
    const hit = event.ray.intersectPlane(plane, new Vector3());
    if (!hit) return;
    grab.current = { plane, offset: hit.sub(new Vector3(...item.position)) };
    (event.target as Element | null)?.setPointerCapture?.(event.pointerId);
    onDrag(true);
    onSelect?.();
  };
  const move = (event: ThreeEvent<PointerEvent>) => {
    if (!grab.current || !onMove) return;
    event.stopPropagation();
    const hit = event.ray.intersectPlane(grab.current.plane, new Vector3());
    if (hit) onMove(item.id, [hit.x - grab.current.offset.x, item.position[1], hit.z - grab.current.offset.z]);
  };
  const up = (event: ThreeEvent<PointerEvent>) => {
    if (!grab.current) return;
    grab.current = null;
    (event.target as Element | null)?.releasePointerCapture?.(event.pointerId);
    onDrag(false);
  };
  return (
    <group
      position={item.position}
      rotation={[0, item.rotation, 0]}
      onClick={onSelect ? (event) => {
        event.stopPropagation();
        onSelect();
      } : undefined}
      onPointerDown={editable ? down : undefined}
      onPointerMove={editable ? move : undefined}
      onPointerUp={editable ? up : undefined}
      onPointerCancel={editable ? up : undefined}
    >
      {children}
      {selected ? (
        <mesh position={[0, item.size[1] / 2, 0]}>
          <boxGeometry args={[item.size[0] + 0.012, item.size[1] + 0.012, item.size[2] + 0.012]} />
          <meshBasicMaterial color="#e3b85c" wireframe transparent opacity={0.75} depthWrite={false} />
        </mesh>
      ) : null}
    </group>
  );
}

export default function StudioScene(props: StudioSceneProps) {
  const { species, dimensions: d, sizing, items, markers, tags, measures, activeItemId, onSelect, selectMeshes = true, onMove, onDrag, view, animate, animals, onCapture, onFailure, lid, strongFlow } = props;
  const t = useTranslations('habitatStudio.scene');
  const controls = useRef<OrbitControlsImpl | null>(null);
  const zoomerRef = useRef<Zoomer | null>(null);
  const shell = useRef<HTMLDivElement>(null);
  // Les commandes écoutent toute la scène : un geste parti d'un repère tourne aussi la cuve.
  const [surface, setSurface] = useState<HTMLDivElement | null>(null);
  const attach = useCallback((node: HTMLDivElement | null) => {
    shell.current = node;
    setSurface(node);
  }, []);
  const [visible, setVisible] = useState(true);
  const [dragging, setDragging] = useState(false);
  const w = d.width / 100;
  const h = d.height / 100;
  const z = d.depth / 100;
  // Au-delà de deux mètres, la lumière et son ombre s'éloignent pour couvrir tout l'enclos.
  const large = Math.max(w, z) > 2 ? Math.max(w, z) : 0;
  const reach = Math.hypot(w, z) * 0.62;
  const aquatic = isAquatic(species);
  const water = sizing.waterLevelCm === null ? null : sizing.waterLevelCm / 100;
  const moving = animate && visible;
  const layer = useRef<HTMLDivElement>(null);
  const lines = measureLines(d);
  const placed = markers.flatMap((marker) => {
    if (marker.position) return [{ marker, position: marker.position }];
    const item = items.find((entry) => entry.id === marker.itemId);
    return item ? [{ marker, position: [item.position[0], item.position[1] + item.size[1] * 0.72, item.position[2]] as Vec3 }] : [];
  });
  const points: Point[] = [
    ...placed.map(({ marker, position }) => ({ key: marker.itemId, position, text: marker.reading })),
    ...tags.map((tag) => ({ key: `tag-${tag.id}`, position: tag.position })),
    ...(measures ? (['width', 'depth', 'height'] as const).map((side) => ({ key: `measure-${side}`, position: lines[side].at })) : []),
  ];

  useZoomGestures(shell, zoomerRef, controls);

  // Coupées sur-le-champ : attendre le rendu suivant laisserait la page partir avec le doigt.
  const drag = (next: boolean) => {
    if (controls.current) controls.current.enabled = !next;
    setDragging(next);
    onDrag?.(next);
  };

  // Hors de l'écran, la scène ne consomme rien.
  useEffect(() => {
    const node = shell.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={attach} className="habitat-studio-canvas">
      <Canvas
        frameloop={moving ? 'always' : 'demand'}
        shadows="soft"
        dpr={[1, 1.75]}
        camera={{ fov: 34, near: 0.01, far: 40, position: [-1, 1, 2] }}
        gl={{ antialias: true, alpha: true, powerPreference: 'default', preserveDrawingBuffer: false }}
        onPointerMissed={() => onSelect(null)}
        onCreated={({ gl }) => {
          gl.domElement.setAttribute('aria-hidden', 'true');
          gl.domElement.addEventListener(
            'webglcontextlost',
            (event) => {
              event.preventDefault();
              // R3F perd aussi le contexte exprès en démontant la scène.
              if (gl.domElement.isConnected) onFailure();
            },
            { once: true },
          );
        }}
      >
        <Time animate={moving} />
        <Framing species={species} dimensions={d} sizing={sizing} items={items} view={view} controls={controls} zoomerRef={zoomerRef} />
        <ambientLight intensity={0.55} />
        <hemisphereLight args={['#fdf8ea', '#5d6b60', 0.75]} />
        <directionalLight
          key={`${w}x${z}x${h}`}
          castShadow
          position={[-w * 0.6 - 0.4, h + Math.max(1.6, large * 0.7), z + 1.1]}
          intensity={aquatic ? 2.1 : 1.9}
          color={aquatic ? '#f3fbf4' : '#fff4df'}
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-camera-left={large ? -reach : -w}
          shadow-camera-right={large ? reach : w}
          shadow-camera-top={large ? reach : h * 1.4}
          shadow-camera-bottom={large ? -reach : -h}
          shadow-camera-far={Math.max(8, large * 4)}
          shadow-bias={-0.0006}
          shadow-normalBias={0.01 * Math.max(1, large / 3)}
        />
        <directionalLight position={[w + 1, h, z * 0.4]} intensity={0.45} color="#cfe3df" />
        {/* Reflets des vitres : quelques panneaux lumineux calculés sur place, aucune image chargée. */}
        <Environment resolution={64} frames={1}>
          <Lightformer form="rect" intensity={1.6} position={[-3, 3, 4]} scale={[4, 3, 1]} color="#fffaf0" />
          <Lightformer form="rect" intensity={0.9} position={[4, 2, 3]} scale={[1.2, 5, 1]} color="#e5f2ee" />
          <Lightformer form="rect" intensity={0.7} position={[0, 5, -1]} rotation={[Math.PI / 2, 0, 0]} scale={[6, 3, 1]} color="#ffffff" />
          <mesh scale={30}>
            <sphereGeometry args={[1, 16, 12]} />
            <meshBasicMaterial color="#8a9790" side={BackSide} />
          </mesh>
        </Environment>
        {isOpenAir(species) || species.layout === 'pond' ? <OpenEnclosure species={species} dimensions={d} /> : <Enclosure species={species} dimensions={d} lid={lid} />}
        <Ground species={species} dimensions={d} sizing={sizing} />
        {water !== null ? <Water dimensions={d} level={water} marine={species.layout === 'marine'} /> : null}
        {strongFlow && water !== null ? <StrongFlow items={items} dimensions={d} level={water} /> : null}
        {items.map((item) => (
          <Movable key={item.id} item={item} selected={activeItemId === item.id} onSelect={selectMeshes ? () => onSelect(item.id) : undefined} onMove={onMove} onDrag={drag}>
            <ItemMesh item={item} water={aquatic || (species.layout === 'paludarium' && item.position[1] < (water ?? 0))} reach={Math.max(0.05, h - sizing.substrateCm / 100)} />
          </Movable>
        ))}
        <Creatures species={species} dimensions={d} sizing={sizing} items={items} count={animals} animate={moving} />
        {measures ? Object.values(lines).map(({ from, to }, i) => <Line key={i} points={[from, to]} color="#80877f" lineWidth={1} />) : null}
        <Projector points={points} layer={layer} />
        <ContactShadows key={`${w}x${z}`} position={[0, -0.029, 0]} opacity={0.42} scale={Math.max(w, z) * 2.4} blur={2.4} far={Math.max(0.5, large * 0.2)} resolution={256} frames={1} color="#1d2b24" />
        <OrbitControls
          ref={controls}
          makeDefault
          domElement={surface ?? undefined}
          enabled={!dragging}
          enablePan={false}
          enableZoom={false}
          enableDamping={false}
          minPolarAngle={0.12}
          maxPolarAngle={Math.PI / 2.02}
          rotateSpeed={0.7}
        />
        <Capture onCapture={onCapture} />
      </Canvas>
      <div ref={layer} className="habitat-studio-layer">
        {placed.map(({ marker }) => (
          <button
            key={marker.itemId}
            type="button"
            data-point={marker.itemId}
            className="habitat-studio-marker"
            aria-label={`${marker.number}. ${marker.label}`}
            title={marker.label}
            aria-pressed={marker.state === undefined ? activeItemId === marker.itemId : marker.state === 'open' || marker.state === 'picked' ? marker.state === 'picked' : undefined}
            data-state={marker.state}
            data-tone={marker.tone}
            onClick={() => onSelect(activeItemId === marker.itemId ? null : marker.itemId)}
          >
            {marker.reading ? (
              <>
                <b>{marker.number}</b>
                <span>{marker.reading}</span>
              </>
            ) : (
              marker.number
            )}
          </button>
        ))}
        {/* Mêmes valeurs dans « Les réglages à viser » : inutile de les lire deux fois. */}
        {tags.map((tag) => (
          <span key={tag.id} data-point={`tag-${tag.id}`} aria-hidden="true" className="habitat-studio-tag" data-tone={tag.tone}>
            {tag.text}
          </span>
        ))}
        {measures
          ? (['width', 'depth', 'height'] as const).map((side) => (
              <span key={side} data-point={`measure-${side}`} aria-hidden="true" className="habitat-studio-measure">
                {measures[side]}
              </span>
            ))
          : null}
      </div>
      {/* La molette et le pincement suffisent à presque tout le monde ; le clavier et un seul doigt passent par ici. */}
      <div className="habitat-studio-zoom noprint">
        <button type="button" aria-label={t('zoomIn')} title={t('zoomIn')} onClick={() => zoomerRef.current?.(0.75)}>
          <Plus size={18} aria-hidden="true" />
        </button>
        <button type="button" aria-label={t('zoomOut')} title={t('zoomOut')} onClick={() => zoomerRef.current?.(1 / 0.75)}>
          <Minus size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** Pause qui sépare deux gestes de molette. */
const GESTURE_GAP_MS = 180;

/**
 * Molette, pavé tactile et pincement. La page garde la main tant que c'est elle qu'on fait défiler : un
 * geste commencé ailleurs continue de la faire défiler, et une cuve déjà entière laisse passer la molette.
 */
function useZoomGestures(shell: RefObject<HTMLDivElement | null>, zoomerRef: RefObject<Zoomer | null>, controls: RefObject<OrbitControlsImpl | null>) {
  useEffect(() => {
    const node = shell.current;
    if (!node) return;
    const at = (x: number, y: number) => {
      const box = node.getBoundingClientRect();
      return { x: ((x - box.left) / box.width) * 2 - 1, y: 1 - ((y - box.top) / box.height) * 2 };
    };

    let pageScrolled = -Infinity;
    let zoomed = -Infinity;
    const elsewhere = (event: WheelEvent) => {
      if (!node.contains(event.target as Node)) pageScrolled = event.timeStamp;
    };
    const wheel = (event: WheelEvent) => {
      const pinch = event.ctrlKey; // Pincement sur un pavé tactile.
      if (!pinch && event.timeStamp - pageScrolled < GESTURE_GAP_MS) {
        pageScrolled = event.timeStamp;
        return;
      }
      const lines = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? 400 : 1;
      const delta = Math.max(-240, Math.min(240, event.deltaY * lines));
      const moved = delta !== 0 && zoomerRef.current?.(Math.exp(delta * (pinch ? 0.01 : 0.0016)), at(event.clientX, event.clientY));
      // Arrivé au bout, l'élan du même geste ne part pas dans la page.
      if (moved || pinch || event.timeStamp - zoomed < GESTURE_GAP_MS) {
        event.preventDefault();
        zoomed = event.timeStamp;
      }
    };

    const fingers = new Map<number, { x: number; y: number }>();
    let spread = 0;
    let height = 0;
    let paused = false;
    const span = () => {
      const [a, b] = [...fingers.values()];
      return { length: Math.hypot(a.x - b.x, a.y - b.y), middle: at((a.x + b.x) / 2, (a.y + b.y) / 2) };
    };
    const down = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') return;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      // Un décor en cours de déplacement garde ses doigts : les commandes sont alors déjà coupées.
      if (fingers.size !== 2 || !controls.current?.enabled) return;
      controls.current.enabled = false;
      paused = true;
      const { length, middle } = span();
      spread = length;
      height = middle.y;
    };
    const move = (event: PointerEvent) => {
      if (!fingers.has(event.pointerId)) return;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (!paused || fingers.size !== 2) return;
      const { length, middle } = span();
      if (length < 10 || spread < 10) return;
      zoomerRef.current?.(spread / length, middle);
      // Les deux doigts qui montent ou descendent ensemble inclinent la vue : un seul fait défiler la page.
      const orbit = controls.current;
      orbit?.setPolarAngle(Math.min(orbit.maxPolarAngle, Math.max(orbit.minPolarAngle, orbit.getPolarAngle() + (middle.y - height) * 1.6)));
      spread = length;
      height = middle.y;
    };
    const up = (event: PointerEvent) => {
      fingers.delete(event.pointerId);
      if (!paused || fingers.size >= 2) return;
      paused = false;
      if (controls.current) controls.current.enabled = true;
    };
    // Deux doigts, ou un décor qu'on déplace : la page ne défile pas.
    const hold = (event: TouchEvent) => {
      if ((event.touches.length > 1 || !controls.current?.enabled) && event.cancelable) event.preventDefault();
    };

    window.addEventListener('wheel', elsewhere, { capture: true, passive: true });
    node.addEventListener('wheel', wheel, { passive: false });
    node.addEventListener('touchmove', hold, { passive: false });
    // En capture : avant que les commandes de rotation ne prennent le second doigt.
    node.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    return () => {
      window.removeEventListener('wheel', elsewhere, true);
      node.removeEventListener('wheel', wheel);
      node.removeEventListener('touchmove', hold);
      node.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, [controls, shell, zoomerRef]);
}
