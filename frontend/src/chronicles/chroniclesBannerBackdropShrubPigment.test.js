import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { chroniclesMapById } from './chroniclesMapCatalog.js';
import { buildTerraScenery, chroniclesBannerBackdropShrubPigment } from './chroniclesTerraScenery.js';

describe('Banner Road distant shrub pigments', () => {
  it('keeps the authored map unchanged and bounds the coherent ring fade', () => {
    const at = (x, y) => chroniclesBannerBackdropShrubPigment(x, y, 21, 15);
    for (let y = -5; y <= 19; y++) {
      for (let x = -5; x <= 25; x++) {
        const a = at(x, y);
        expect(a.grove).toBeGreaterThanOrEqual(0);
        expect(a.grove).toBeLessThanOrEqual(1);
        expect(a.strength).toBeGreaterThanOrEqual(0);
        expect(a.strength).toBeLessThanOrEqual(0.66);
        expect(a.haze).toBeLessThanOrEqual(0.36);
        expect(Math.abs(a.grove - at(x + 1, y).grove)).toBeLessThan(0.27);
        expect(a).toEqual(at(x, y));
      }
    }
    expect(at(10, 7).strength).toBe(0);
    expect(at(-1, 7).strength).toBeCloseTo(0.35);
    expect(at(-2, 7).strength).toBeCloseTo(0.50);
    expect(at(-3, 7).strength).toBeCloseTo(0.65);
    expect(at(-4, 7).strength).toBe(at(-3, 7).strength);
  });

  it.each([true, false])('tints real outer bushes only within the existing batch (coarse=%s)', coarsePointer => {
    const map = chroniclesMapById('banner-road-first-book');
    const center = { x: 10, y: 7 };
    const args = { grid: map.grid, center, biome: map.biome, mapId: map.id, coarsePointer };
    const scene = buildTerraScenery(args);
    const mesh = scene.getObjectByName('chronicles-terra-bush');
    const twin = buildTerraScenery(args).getObjectByName(mesh.name);
    expect(mesh.isInstancedMesh).toBe(true);
    expect(mesh.count).toBe(twin.count);
    expect([...mesh.instanceColor.array]).toEqual([...twin.instanceColor.array]);
    expect(scene.children.filter(child => child.name === mesh.name)).toHaveLength(1);
    const palette = ['#f1f0df', '#dce8d4', '#ffffff', '#e8e9d9'].map(c => new THREE.Color(c));
    const fresh = new THREE.Color('#d8e5d9'), dry = new THREE.Color('#efe4c7');
    const mist = new THREE.Color('#d8e1e0');
    const matrix = new THREE.Matrix4(), actual = new THREE.Color();
    let near = 0, far = 0;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      mesh.getColorAt(i, actual);
      const x = Math.round(matrix.elements[12] / 4) + center.x;
      const y = Math.round(matrix.elements[14] / 4) + center.y;
      const { grove, strength, haze } = chroniclesBannerBackdropShrubPigment(x, y, 21, 15);
      const target = fresh.clone().lerp(dry, grove).lerp(mist, haze);
      const expected = palette.map(c => c.clone().lerp(target, strength));
      expect(expected.some(c => Math.max(Math.abs(c.r - actual.r),
        Math.abs(c.g - actual.g), Math.abs(c.b - actual.b)) < 1e-6)).toBe(true);
      if (strength === 0) near++;
      else far++;
    }
    expect(near).toBeGreaterThan(0);
    expect(far).toBeGreaterThan(0);
  });
});
