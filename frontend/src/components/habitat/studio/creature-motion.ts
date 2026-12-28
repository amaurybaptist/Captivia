import { Box3, BufferAttribute, type BufferGeometry, Euler, Vector3 } from 'three';
import type { Dimensions, SceneItem, Vec3 } from '@/lib/habitat/studio/types';
import { footprint } from '@/lib/habitat/studio/layout';

type Spot = { position: Vec3; rotation: Vec3 };
export type AnimalMotion = 'bird' | 'reptile';

/** A subtle pose morph, computed once. Vertices stay inside the original individual silhouette bounds. */
export function addCreaturePose(geometry: BufferGeometry, kind: AnimalMotion) {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const p = geometry.getAttribute('position');
  const target = new Float32Array(p.count * 3);
  const height = Math.max(0.001, box.max.y - box.min.y);
  const width = Math.max(0.001, box.max.x - box.min.x);
  const depth = box.max.z - box.min.z;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const up = (y - box.min.y) / height;
    const front = (x - box.min.x) / width;
    // Birds turn their heads without sliding their feet; reptiles flex the tail/body, keeping the belly grounded.
    const weight = kind === 'bird' ? Math.max(0, (up - 0.53) / 0.47) ** 2 : Math.max(0, (0.65 - front) / 0.65) * Math.min(1, up * 5);
    const bend = kind === 'bird' ? 0.22 : -0.18;
    target[i * 3] = x;
    target[i * 3 + 1] = Math.max(box.min.y, y - height * weight * (kind === 'bird' ? 0.045 : 0.022));
    target[i * 3 + 2] = z + weight * bend * (bend > 0 ? box.max.z - z : z - box.min.z) * Math.min(1, depth / 0.001);
  }
  geometry.morphAttributes.position = [new BufferAttribute(target, 3)];
  return geometry;
}

/** Conservative world-space bounds of the starting pose; translations are only allowed into clear space. */
export function clearMotion(geometry: BufferGeometry, spot: Spot, d: Dimensions, items: SceneItem[], kind: AnimalMotion) {
  const box = geometry.boundingBox ?? new Box3().setFromBufferAttribute(geometry.getAttribute('position') as BufferAttribute);
  const world = new Box3();
  const turn = new Euler(...spot.rotation);
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    world.expandByPoint(new Vector3(x, y, z).applyEuler(turn).add(new Vector3(...spot.position)));
  }
  const margin = 0.005;
  const availableY = Math.max(0, d.height / 100 - world.max.y - margin);
  // Perched/arboreal animals stay upon the support, with head movement rather than sliding through a branch.
  const elevated = items.some((item) => {
    if (!['perch', 'branch', 'platform'].includes(item.kind)) return false;
    const [w, depth] = footprint(item);
    return Math.abs(spot.position[0] - item.position[0]) < w / 2 + margin && Math.abs(spot.position[2] - item.position[2]) < depth / 2 + margin && spot.position[1] > item.position[1] + margin;
  });
  if (elevated) return { x: 0, z: 0, hop: 0 };
  const xRoom = Math.max(0, Math.min(world.min.x + d.width / 200, d.width / 200 - world.max.x) - margin);
  const zRoom = Math.max(0, Math.min(world.min.z + d.depth / 200, d.depth / 200 - world.max.z) - margin);
  const desired = Math.min(0.075, (box.max.x - box.min.x) * (kind === 'bird' ? 0.10 : 0.16));
  let x = Math.min(xRoom, desired), z = Math.min(zRoom, desired / 2);
  let hop = kind === 'bird' ? Math.min(availableY, desired * 0.55) : 0;
  // Include all scenery conservatively. If the starting pose is too close, leave it in place.
  for (const item of items) {
    const [w, depth] = footprint(item);
    const [ix, iy, iz] = item.position;
    if (iy + item.size[1] < world.min.y - margin || iy > world.max.y + hop + margin) continue;
    if (ix + w / 2 < world.min.x - x - margin || ix - w / 2 > world.max.x + x + margin || iz + depth / 2 < world.min.z - z - margin || iz - depth / 2 > world.max.z + z + margin) continue;
    x = 0; z = 0; hop = 0;
    break;
  }
  return { x, z, hop };
}

/** No random decisions, allocations or React updates are needed per frame. */
export function poseAmount(time: number, index: number, kind: AnimalMotion) {
  const phase = time * (kind === 'bird' ? 1.7 : 0.95) + index * 2.13;
  return (1 - Math.cos(phase)) / 2;
}
