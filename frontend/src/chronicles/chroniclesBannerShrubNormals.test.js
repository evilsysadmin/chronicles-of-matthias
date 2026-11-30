import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { chroniclesMapById } from './chroniclesMapCatalog.js';
import { buildTerraScenery, chroniclesLayeredShrubGeometry } from './chroniclesTerraScenery.js';

describe('Banner Road smooth shrub lobe normals', () => {
  it.each([true, false])('keeps normalized, outward, seam-consistent normals (coarse=%s)', coarsePointer => {
    const shrub = chroniclesLayeredShrubGeometry({ coarsePointer, woodland: true });
    const copy = chroniclesLayeredShrubGeometry({ coarsePointer, woodland: true });
    const p = shrub.getAttribute('position'), n = shrub.getAttribute('normal');
    const centers = [[0.04, -0.24, -0.02], [-0.46, -0.31, 0.16],
      ...(!coarsePointer ? [[0.41, -0.29, -0.28]] : [])];
    expect(p.count / 3).toBe(coarsePointer ? 40 : 240);
    expect(n.count).toBe(p.count);
    expect(n.array).toEqual(copy.getAttribute('normal').array);
    const count = p.count / centers.length;
    let duplicates = 0;
    for (let lobe = 0; lobe < centers.length; lobe++) {
      const seen = new Map(), center = new THREE.Vector3(...centers[lobe]);
      for (let j = 0; j < count; j++) {
        const i = lobe * count + j;
        const pos = new THREE.Vector3().fromBufferAttribute(p, i);
        const normal = new THREE.Vector3().fromBufferAttribute(n, i);
        expect(normal.length()).toBeCloseTo(1, 6);
        expect(normal.dot(pos.clone().sub(center))).toBeGreaterThan(0);
        const key = pos.toArray().map(v => Math.round(v * 1e5)).join(',');
        const previous = seen.get(key);
        if (previous) {
          expect(previous.distanceTo(normal)).toBeLessThan(0.0001);
          duplicates++;
        } else seen.set(key, normal);
      }
    }
    expect(duplicates).toBeGreaterThan(0);
    shrub.dispose();
    copy.dispose();
  });

  it.each([true, false])('enables smooth shading only on the real C3 bush batch (coarse=%s)', coarsePointer => {
    const map = chroniclesMapById('banner-road-first-book');
    const args = { grid: map.grid, center: { x: 10, y: 7 }, biome: map.biome, coarsePointer };
    const scene = buildTerraScenery({ ...args, mapId: map.id });
    const bush = scene.getObjectByName('chronicles-terra-bush');
    const generic = buildTerraScenery({ ...args, mapId: 'terra-c4' })
      .getObjectByName(bush.name);
    expect(bush.isInstancedMesh).toBe(true);
    expect(scene.children.filter(child => child.name === bush.name)).toHaveLength(1);
    expect(bush.material.flatShading).toBe(false);
    expect(generic.material.flatShading).toBe(coarsePointer);
    expect(bush.geometry.getAttribute('position').count / 3).toBe(coarsePointer ? 40 : 240);
  });
});
