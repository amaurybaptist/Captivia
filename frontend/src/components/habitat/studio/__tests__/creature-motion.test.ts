import { BoxGeometry } from 'three';
import { creatureGeometry } from '../creatures';
import { addCreaturePose, clearMotion, poseAmount } from '../creature-motion';

const spot = { position: [0, 0.1, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number] };

describe('animation des animaux', () => {
  it.each([['melopsittacus_undulatus', 'bird'], ['leopard', 'reptile'], ['python', 'reptile']] as const)('%s : la pose est différente sans dépasser le volume initial', (id, kind) => {
    const geometry = addCreaturePose(creatureGeometry(id, 0.3)!, kind);
    const original = geometry.getAttribute('position');
    const pose = geometry.morphAttributes.position[0];
    const box = geometry.boundingBox!;
    expect(pose.count).toBe(original.count);
    let changed = 0;
    for (let i = 0; i < original.count; i++) {
      if (Math.abs(pose.getZ(i) - original.getZ(i)) > 1e-6) changed++;
      expect(pose.getX(i)).toBeLessThanOrEqual(box.max.x + 1e-6);
      expect(pose.getY(i)).toBeGreaterThanOrEqual(box.min.y - 1e-6);
      expect(pose.getZ(i)).toBeGreaterThanOrEqual(box.min.z - 1e-6);
      expect(pose.getZ(i)).toBeLessThanOrEqual(box.max.z + 1e-6);
    }
    expect(changed).toBeGreaterThan(0);
    geometry.dispose();
  });
  it('ne dépasse pas le bord et conserve une position sans glissement sur un perchoir', () => {
    const geometry = new BoxGeometry(0.2, 0.2, 0.2);
    const room = clearMotion(geometry, spot, { width: 100, height: 100, depth: 100 }, [], 'bird');
    expect(room.x).toBeGreaterThan(0);
    expect(room.hop).toBeGreaterThan(0);
    const tight = clearMotion(geometry, spot, { width: 20, height: 20, depth: 20 }, [], 'bird');
    expect(tight).toEqual({ x: 0, z: 0, hop: 0 });
    const perch = { kind: 'perch', position: [0, 0, 0], rotation: 0, size: [0.5, 0.1, 0.05] } as Parameters<typeof clearMotion>[3][number];
    expect(clearMotion(geometry, spot, { width: 100, height: 100, depth: 100 }, [perch], 'bird')).toEqual({ x: 0, z: 0, hop: 0 });
    geometry.dispose();
  });
  it('déphasage déterministe et amplitude bornée', () => {
    expect(poseAmount(0, 0, 'bird')).toBe(0);
    expect(poseAmount(1, 0, 'bird')).not.toBe(poseAmount(1, 1, 'bird'));
    for (let t = 0; t < 100; t++) expect(poseAmount(t, 3, 'reptile')).toBeGreaterThanOrEqual(0);
  });
});

import { buildScene, restingSpot, footprint } from '@/lib/habitat/studio/layout';
import { getHabitatSpecies, HABITAT_RULES } from '@/lib/habitat/studio/species';
import { startingDimensions } from '@/lib/habitat/studio/sizing';
import { reptileRoute, reptileRoutePose, birdPerchMotion, birdHopPose } from '../creature-motion';
import { getStudioSpecies } from '@/lib/habitat/studio/catalog';

test('gecko par défaut : déplacement visible, borné, sans traverser les éléments du décor', () => {
  const species = getHabitatSpecies('leopard')!;
  const d = startingDimensions(species);
  const { items, sizing } = buildScene(species, d, HABITAT_RULES);
  const spot = restingSpot(species, d, sizing, items)!;
  const geometry = addCreaturePose(creatureGeometry(species.id, (species.adultLengthCm!.min + species.adultLengthCm!.max) / 200)!, 'reptile');
  const route = reptileRoute(geometry, spot, d, items)!;
  expect(route).not.toBeNull();
  expect(route.radiusX * 2).toBeGreaterThanOrEqual(0.16);
  const box = geometry.boundingBox!;
  for (let i = 0; i < 360; i++) {
    const { x, z, yaw } = reptileRoutePose(route, route.period * i / 360);
    for (const bx of [box.min.x, box.max.x]) for (const bz of [box.min.z, box.max.z]) {
      const cx = x + bx * Math.cos(yaw) + bz * Math.sin(yaw);
      const cz = z - bx * Math.sin(yaw) + bz * Math.cos(yaw);
      expect(Math.abs(cx)).toBeLessThan(d.width / 200);
      expect(Math.abs(cz)).toBeLessThan(d.depth / 200);
      for (const item of items) {
        if (item.position[1] > spot.position[1] + box.max.y || item.position[1] + item.size[1] < spot.position[1] + box.min.y) continue;
        const [w, depth] = footprint(item);
        expect(Math.abs(cx - item.position[0]) > w / 2 || Math.abs(cz - item.position[2]) > depth / 2).toBe(true);
      }
    }
  }
  geometry.dispose();
});


test('perruche : elle se déplace sur son perchoir, sans quitter le support ni toucher un congénère', () => {
  const species = getStudioSpecies('melopsittacus_undulatus')!;
  const d = startingDimensions(species);
  const { items, sizing } = buildScene(species, d, HABITAT_RULES);
  const spots = [restingSpot(species, d, sizing, items, 0)!, restingSpot(species, d, sizing, items, 1)!];
  const geometry = addCreaturePose(creatureGeometry(species.id, (species.adultLengthCm!.min + species.adultLengthCm!.max) / 200)!, 'bird');
  const path = birdPerchMotion(geometry, spots[0], d, items, [spots[1]])!;
  expect(path).not.toBeNull();
  expect(path.to - path.from).toBeGreaterThan(0.08);
  expect(path.hop).toBeGreaterThan(0.015);
  const second = birdPerchMotion(geometry, spots[1], d, items, [spots[0]])!;
  expect(second).not.toBeNull();
  expect(second.to - second.from).toBeGreaterThanOrEqual(0.08);
  for (let t = 0; t < 10; t += 0.05) {
    const p = birdHopPose(path, t, 0);
    expect(Math.abs(p.x * path.axisZ - p.z * path.axisX)).toBeLessThan(1e-8);
    expect(p.y).toBeGreaterThanOrEqual(0);
    expect(p.y).toBeLessThanOrEqual(path.hop + 1e-8);
  }
  geometry.dispose();
});
