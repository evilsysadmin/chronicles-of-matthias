import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildTerraScenery } from './chroniclesTerraScenery.js';
import { chroniclesMapById } from './chroniclesMapCatalog.js';

describe('Banner Road microrelief habitat pigments', () => {
  it.each([true, false])('shares terrain habitat without altering geometry or placement (coarse=%s)', coarsePointer => {
    const map = chroniclesMapById('banner-road-first-book');
    const args = { grid: map.grid, center: { x: 10, y: 7 }, biome: map.biome,
      mapId: map.id, coarsePointer };
    const name = 'chronicles-terra-microrelief';
    const base = buildTerraScenery(args).getObjectByName(name);
    const samples = [];
    const dry = buildTerraScenery({ ...args, meadowHabitat: (x, y) => {
      samples.push([x, y]);
      return { dry: 1, fresh: 0 };
    } }).getObjectByName(name);
    const fresh = buildTerraScenery({ ...args, meadowHabitat: () => ({ dry: 0, fresh: 1 }) })
      .getObjectByName(name);
    expect(base.count).toBeGreaterThan(0);
    expect(dry.count).toBe(base.count);
    expect(fresh.count).toBe(base.count);
    for (const mesh of [dry, fresh]) {
      expect(mesh.instanceMatrix.array).toEqual(base.instanceMatrix.array);
      expect(mesh.geometry.getAttribute('position').array)
        .toEqual(base.geometry.getAttribute('position').array);
    }
    const a = new THREE.Color(), b = new THREE.Color(), c = new THREE.Color();
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < base.count; i++) {
      base.getMatrixAt(i, matrix);
      expect(samples.some(([x, y]) => Math.abs(x - (matrix.elements[12] / 4 + 10)) < 1e-6
        && Math.abs(y - (matrix.elements[14] / 4 + 7)) < 1e-6)).toBe(true);
      base.getColorAt(i, a);
      dry.getColorAt(i, b);
      fresh.getColorAt(i, c);
      expect(b.r).toBeCloseTo(a.r, 6);
      expect(b.g).toBeCloseTo(a.g * 0.95, 6);
      expect(b.b).toBeCloseTo(a.b * 0.85, 6);
      expect(c.r).toBeCloseTo(a.r * 0.90, 6);
      expect(c.g).toBeCloseTo(a.g * 0.975, 6);
      expect(c.b).toBeCloseTo(a.b, 6);
    }
  });
});
