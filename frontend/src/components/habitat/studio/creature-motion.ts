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
    const bend = kind === 'bird' ? 0.68 : -0.72;
    target[i * 3] = x;
    target[i * 3 + 1] = Math.max(box.min.y, y - height * weight * 0.12);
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
  const phase = time * (kind === 'bird' ? 1.7 : 3.2) + index * 2.13;
  return (1 - Math.cos(phase)) / 2;
}


export interface ReptileRoute {
  centerX: number; centerZ: number; radiusX: number; radiusZ: number;
  pivotX: number; pivotZ: number; period: number;
}

/** A closed, conservative clear corridor; the full animal fits in its swept horizontal disc.
 * Search once at scene changes, not each frame. A crowded habitat keeps the animal in place.
 */
export function reptileRoute(geometry: BufferGeometry, spot: Spot, d: Dimensions, items: SceneItem[]): ReptileRoute | null {
  const box = geometry.boundingBox;
  if (!box || Math.abs(spot.rotation[2]) > 0.05) return null;
  // Don't detach animals from platforms or branches.
  if (items.some((item) => {
    if (!['platform', 'branch', 'perch'].includes(item.kind)) return false;
    const [w, depth] = footprint(item);
    return spot.position[1] > item.position[1] + 0.025 && Math.abs(spot.position[0] - item.position[0]) <= w / 2 && Math.abs(spot.position[2] - item.position[2]) <= depth / 2;
  })) return null;
  const pivotX = (box.min.x + box.max.x) / 2;
  const pivotZ = (box.min.z + box.max.z) / 2;
  const bodyRadius = Math.hypot((box.max.x - box.min.x) / 2, (box.max.z - box.min.z) / 2);
  const width = d.width / 100, depth = d.depth / 100;
  const yMin = spot.position[1] + box.min.y, yMax = spot.position[1] + box.max.y;
  if (yMin < 0 || yMax > d.height / 100) return null;
  const margin = 0.008;
  const obstacle = items.flatMap((item) => {
    if (item.position[1] + item.size[1] < yMin - margin || item.position[1] > yMax + margin) return [];
    const [w, z] = footprint(item);
    return [{ x: item.position[0], z: item.position[2], w: w / 2, d: z / 2 }];
  });
  const originX = spot.position[0] + pivotX * Math.cos(spot.rotation[1]) + pivotZ * Math.sin(spot.rotation[1]);
  const originZ = spot.position[2] - pivotX * Math.sin(spot.rotation[1]) + pivotZ * Math.cos(spot.rotation[1]);
  // Search widest first; prefer the foreground and nearby original rest location.
  const xs = Array.from({ length: 15 }, (_, i) => (i / 14 - 0.5) * width * 0.8);
  const zs = Array.from({ length: 13 }, (_, i) => (0.45 - i / 12 * 0.9) * depth);
  const centers = xs.flatMap((x) => zs.map((z) => ({ x, z, distance: Math.hypot(x - originX, z - originZ) - z * 0.15 })));
  centers.sort((a, b) => a.distance - b.distance);
  const samples = 72;
  for (const rx of [0.26, 0.21, 0.16, 0.12, 0.08, 0.045].map((r) => Math.min(r, width * 0.24))) {
    for (const rz of [0.55, 0.35, 0.22].map((r) => Math.min(rx * r, depth * 0.20))) {
      // A point between sampled positions is within this padding of one sample.
      const clearance = bodyRadius + margin + Math.max(rx, rz) * Math.PI / samples;
      for (const center of centers) {
        if (Math.abs(center.x) + rx + clearance > width / 2 || Math.abs(center.z) + rz + clearance > depth / 2) continue;
        let safe = true;
        for (let i = 0; i < samples && safe; i++) {
          const a = i * Math.PI * 2 / samples;
          const x = center.x + Math.cos(a) * rx;
          const z = center.z + Math.sin(a) * rz;
          safe = obstacle.every((o) => Math.hypot(Math.max(0, Math.abs(x - o.x) - o.w), Math.max(0, Math.abs(z - o.z) - o.d)) >= clearance);
        }
        if (safe) return { centerX: center.x, centerZ: center.z, radiusX: rx, radiusZ: rz, pivotX, pivotZ, period: Math.max(9, rx * 36) };
      }
    }
  }
  return null;
}

/** Face the direction of travel and turn about the geometric centre of the animal. */
export function reptileRoutePose(route: ReptileRoute, time: number) {
  const angle = time * Math.PI * 2 / route.period;
  const yaw = Math.atan2(-Math.cos(angle) * route.radiusZ, -Math.sin(angle) * route.radiusX);
  const x = route.centerX + Math.cos(angle) * route.radiusX - route.pivotX * Math.cos(yaw) - route.pivotZ * Math.sin(yaw);
  const z = route.centerZ + Math.sin(angle) * route.radiusZ + route.pivotX * Math.sin(yaw) - route.pivotZ * Math.cos(yaw);
  return { x, z, yaw };
}


export interface PerchMotion { axisX: number; axisZ: number; from: number; to: number; hop: number }

/** A bird takes small sideways hops along its own perch. A swept box checks the complete
 * silhouette (including its tail), the enclosure, furniture, and neighbouring animals. */
export function birdPerchMotion(geometry: BufferGeometry, spot: Spot, d: Dimensions, items: SceneItem[], others: Spot[]): PerchMotion | null {
  const box = geometry.boundingBox;
  if (!box) return null;
  const findPerch = (s: Spot) => items.find((item) => {
    if (item.kind !== 'perch' || Math.abs(s.position[1] - item.position[1] - item.size[1]) > 0.008) return false;
    const dx = s.position[0] - item.position[0], dz = s.position[2] - item.position[2];
    const across = dx * Math.sin(item.rotation) + dz * Math.cos(item.rotation);
    const along = dx * Math.cos(item.rotation) - dz * Math.sin(item.rotation);
    return Math.abs(across) < item.size[2] / 2 + 0.008 && Math.abs(along) < item.size[0] / 2;
  });
  const perch = findPerch(spot);
  if (!perch) return null;
  const margin = 0.008;
  const directionLimit = 0.13;
  const world = (s: Spot) => {
    const result = new Box3();
    const turn = new Euler(...s.rotation);
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) result.expandByPoint(new Vector3(x, y, z).applyEuler(turn).add(new Vector3(...s.position)));
    return result;
  };
  const bound = world(spot);
  const hop = Math.max(0, Math.min(0.035, (box.max.y - box.min.y) * 0.20, d.height / 100 - bound.max.y - margin));
  const obstacles = items.flatMap((item) => {
    if (item.id === perch.id) return [];
    const [w, depth] = footprint(item);
    const [x, y, z] = item.position;
    return [new Box3(new Vector3(x - w / 2, y, z - depth / 2), new Vector3(x + w / 2, y + item.size[1], z + depth / 2))];
  });
  // Reserve the entire neighbouring bird's potential sweep along its own support.
  for (const other of others) {
    const b = world(other);
    const support = findPerch(other);
    const mx = support ? Math.abs(Math.cos(support.rotation)) * directionLimit : 0.075;
    const mz = support ? Math.abs(Math.sin(support.rotation)) * directionLimit : 0.075;
    b.min.x -= mx + margin; b.max.x += mx + margin;
    b.min.z -= mz + margin; b.max.z += mz + margin;
    b.max.y += 0.035 + margin;
    obstacles.push(b);
  }
  const axisX = Math.cos(perch.rotation), axisZ = -Math.sin(perch.rotation);
  const along = (spot.position[0] - perch.position[0]) * axisX + (spot.position[2] - perch.position[2]) * axisZ;
  const fits = (dist: number) => {
    if (Math.abs(along + dist) > perch.size[0] / 2 - margin) return false;
    const moved = bound.clone().translate(new Vector3(dist * axisX, 0, dist * axisZ)).expandByScalar(margin);
    moved.max.y += hop;
    if (moved.min.x < -d.width / 200 || moved.max.x > d.width / 200 || moved.min.z < -d.depth / 200 || moved.max.z > d.depth / 200 || moved.min.y < 0 || moved.max.y > d.height / 100) return false;
    return obstacles.every((o) => !o.intersectsBox(moved));
  };
  // An original resting pose may already be too close to a bowl or swing. Select a contiguous
  // safe interval on the same support instead of keeping that bird immobilised there.
  const intervals: { from: number; to: number }[] = [];
  let interval: { from: number; to: number } | null = null;
  for (let i = -26; i <= 26; i++) {
    const distance = i * 0.005;
    if (!fits(distance)) { interval = null; continue; }
    if (interval) interval.to = distance;
    else { interval = { from: distance, to: distance }; intervals.push(interval); }
  }
  intervals.sort((a, b) => (b.to - b.from) - (a.to - a.from));
  const safe = intervals[0];
  return safe ? { axisX, axisZ, from: safe.from, to: safe.to, hop } : null;
}

/** Short hops interleaved with rests, rather than a continuously floating bird. */
export function birdHopPose(route: PerchMotion, time: number, index: number) {
  const sequence = (time * 1.24 + index * 1.7) % 8;
  const step = Math.floor(sequence);
  const fraction = Math.min(1, (sequence - step) / 0.62);
  // 4 hops from one end to the other, followed by 4 back.
  const from = step <= 4 ? step / 4 : (8 - step) / 4;
  const next = step < 4 ? (step + 1) / 4 : (7 - step) / 4;
  const progress = from + (next - from) * (fraction * fraction * (3 - 2 * fraction));
  const dist = route.from + (route.to - route.from) * progress;
  const up = Math.sin(fraction * Math.PI) * route.hop;
  return { x: route.axisX * dist, z: route.axisZ * dist, y: up };
}
