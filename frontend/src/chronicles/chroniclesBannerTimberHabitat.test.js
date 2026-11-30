import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { chroniclesMapById } from './chroniclesMapCatalog.js';
import { buildTerraScenery } from './chroniclesTerraScenery.js';

describe('Banner Road fallen timber habitat pigments', () => {
  it.each([true, false])('matches local meadow habitat without moving timber (coarse=%s)', coarsePointer => {
    const map = chroniclesMapById('banner-road-first-book');
    const center = { x: 10, y: 7 };
    const args = { grid: map.grid, center, biome: map.biome, mapId: map.id, coarsePointer };
    const habitat = (x, y) => ({
      dry: 0.5 + 0.5 * Math.sin(x * 0.4 + y * 0.3),
      fresh: 0.5 + 0.5 * Math.cos(x * 0.3 - y * 0.4),
    });
    const baseline = buildTerraScenery(args).getObjectByName('chronicles-terra-fallenWood');
    const tinted = buildTerraScenery({ ...args, meadowHabitat: habitat })
      .getObjectByName(baseline.name);
    const neutral = buildTerraScenery({ ...args, meadowHabitat: () => ({ dry: 0, fresh: 0 }) })
      .getObjectByName(baseline.name);
    expect(tinted.count).toBe(baseline.count);
    expect(tinted.count).toBeGreaterThan(0);
    expect(tinted.geometry.getAttribute('position').array)
      .toEqual(baseline.geometry.getAttribute('position').array);
    expect(tinted.instanceMatrix.array).toEqual(baseline.instanceMatrix.array);
    expect(neutral.instanceColor.array).toEqual(baseline.instanceColor.array);
    const matrix = new THREE.Matrix4(), a = new THREE.Color(), b = new THREE.Color();
    for (let i = 0; i < baseline.count; i++) {
      baseline.getMatrixAt(i, matrix);
      const { dry, fresh } = habitat(matrix.elements[12] / 4 + center.x,
        matrix.elements[14] / 4 + center.y);
      baseline.getColorAt(i, a);
      tinted.getColorAt(i, b);
      expect(b.r).toBeCloseTo(a.r * (1 - 0.08 * fresh), 6);
      expect(b.g).toBeCloseTo(a.g * (1 - 0.035 * dry - 0.02 * fresh), 6);
      expect(b.b).toBeCloseTo(a.b * (1 - 0.12 * dry), 6);
    }
  });
});
