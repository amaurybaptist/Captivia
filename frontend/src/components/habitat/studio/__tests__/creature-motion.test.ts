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
