import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { chroniclesMapById } from './chroniclesMapCatalog.js';
import { buildTerraScenery } from './chroniclesTerraScenery.js';

describe('Banner Road distant bark haze', () => {
  it.each([true, false])('matches crown depth without recolouring authored trees (coarse=%s)', coarsePointer => {
    const map = chroniclesMapById('banner-road-first-book');
    const center = { x: 10, y: 7 };
    const options = { grid: map.grid, center, biome: map.biome, mapId: map.id, coarsePointer };
    const scene = buildTerraScenery(options);
    const trunk = scene.getObjectByName('chronicles-terra-broadleafTrunk');
    const crown = scene.getObjectByName('chronicles-terra-crown');
    const twin = buildTerraScenery(options).getObjectByName(trunk.name);
    expect(trunk.isInstancedMesh).toBe(true);
    expect(trunk.count).toBe(crown.count);
    expect(scene.children.filter(child => child.name === trunk.name)).toHaveLength(1);
    expect(trunk.instanceMatrix.array).toEqual(twin.instanceMatrix.array);
    expect(trunk.instanceColor.array).toEqual(twin.instanceColor.array);
    const warm = new THREE.Color('#bba58b');
    const pale = new THREE.Color('#f2f2ea');
    const mist = new THREE.Color('#d8e1e0');
    const pose = new THREE.Matrix4(), actual = new THREE.Color();
    const seen = new Set();
    let paleNear = 0, warmNear = 0;
    for (let i = 0; i < trunk.count; i++) {
      trunk.getMatrixAt(i, pose);
      trunk.getColorAt(i, actual);
      const x = Math.round(pose.elements[12] / 4) + center.x;
      const y = Math.round(pose.elements[14] / 4) + center.y;
      const ring = Math.max(0, -x, x - map.grid[0].length + 1,
        -y, y - map.grid.length + 1);
      const n = Math.sin(x * 127.1 + y * 311.7 + 881 * 74.7) * 43758.5453;
      const isPale = map.grid[y]?.[x] === '#' && n - Math.floor(n) > 0.56;
      const base = isPale ? pale : warm;
      const weight = Math.min(3, ring) * 0.066;
      const expected = base.clone().lerp(mist, weight);
      expect(actual.r).toBeCloseTo(expected.r, 6);
      expect(actual.g).toBeCloseTo(expected.g, 6);
      expect(actual.b).toBeCloseTo(expected.b, 6);
      const distance = c => Math.hypot(c.r - mist.r, c.g - mist.g, c.b - mist.b);
      expect(distance(actual)).toBeCloseTo(distance(base) * (1 - weight), 6);
      seen.add(Math.min(3, ring));
      if (!ring && isPale) paleNear++;
      if (!ring && !isPale) warmNear++;
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
    expect(paleNear).toBeGreaterThan(0);
    expect(warmNear).toBeGreaterThan(0);
  });
});
