import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { chroniclesMapById } from './chroniclesMapCatalog.js';
import { buildTerraScenery, chroniclesBannerOldWallGeometry } from './chroniclesTerraScenery.js';

describe('Banner Road weathered dry-stone boundary remnants', () => {
  it.each([true, false])('merges staggered irregular stone courses into one bounded mesh (coarse=%s)', coarsePointer => {
    const geometry = chroniclesBannerOldWallGeometry({ coarsePointer });
    const copy = chroniclesBannerOldWallGeometry({ coarsePointer });
    const p = geometry.getAttribute('position');
    expect(geometry.index.count / 3).toBe(coarsePointer ? 84 : 132);
    expect(geometry.getAttribute('uv').count).toBe(p.count);
    expect(geometry.getAttribute('color').count).toBe(p.count);
    expect(geometry.boundingBox.min.y).toBeCloseTo(-0.08, 6);
    expect(geometry.boundingBox.max.y).toBeGreaterThan(0.67);
    expect(geometry.boundingBox.max.y).toBeLessThan(0.82);
    expect(geometry.boundingBox.max.x).toBeLessThan(1.72);
    expect(geometry.boundingBox.min.x).toBeGreaterThan(-1.72);
    expect(geometry.boundingBox.max.z).toBeLessThan(0.34);
    expect(geometry.boundingBox.min.z).toBeGreaterThan(-0.34);
    expect([...p.array]).toEqual([...copy.getAttribute('position').array]);
    expect([...geometry.getAttribute('color').array]).toEqual([...copy.getAttribute('color').array]);
    expect([...geometry.getAttribute('normal').array].every(Number.isFinite)).toBe(true);
    // Measure linear vertex luminance, not RGB hex averages. The existing
    // mineral texture multiplies these pigments in the actual renderer.
    const color = geometry.getAttribute('color');
    const luma = i => 0.2126 * color.getX(i) + 0.7152 * color.getY(i) + 0.0722 * color.getZ(i);
    for (let i = 0; i < color.count; i++) {
      expect(luma(i)).toBeGreaterThan(0.38);
      expect(luma(i)).toBeLessThan(0.70);
    }
    // BoxGeometry uses 24 vertices per block; test both mossy lower corners
    // and the exposed pale top of every stone, independent of LOD.
    for (let start = 0; start < p.count; start += 24) {
      const indices = Array.from({ length: 24 }, (_, i) => start + i);
      const low = indices.reduce((a, b) => p.getY(a) < p.getY(b) ? a : b);
      const high = indices.reduce((a, b) => p.getY(a) > p.getY(b) ? a : b);
      expect(luma(high) - luma(low)).toBeGreaterThan(0.015);
    }
    geometry.dispose();
    copy.dispose();
  });
  it.each([true, false])('uses only three existing blocked cells away from the gateway standards (coarse=%s)', coarsePointer => {
    const map = chroniclesMapById('banner-road-first-book');
    const center = { x: 10, y: 7 };
    const args = { grid: map.grid, center, biome: map.biome, mapId: map.id, coarsePointer };
    const scene = buildTerraScenery(args);
    const wall = scene.getObjectByName('chronicles-terra-bannerOldWall');
    expect(wall).toBeInstanceOf(THREE.InstancedMesh);
    expect(wall.count).toBe(3);
    expect(wall.material.vertexColors).toBe(true);
    expect(wall.material.map).toBeTruthy();
    const matrix = new THREE.Matrix4();
    for (const [i, x] of [8, 12, 13].entries()) {
      wall.getMatrixAt(i, matrix);
      expect(map.grid[4][x]).toBe('#');
      const bounds = wall.geometry.boundingBox.clone().applyMatrix4(matrix);
      const wx = (x - center.x) * 4, wz = (4 - center.y) * 4;
      expect(bounds.min.x).toBeGreaterThan(wx - 2);
      expect(bounds.max.x).toBeLessThan(wx + 2);
      expect(bounds.min.z).toBeGreaterThan(wz - 2);
      expect(bounds.max.z).toBeLessThan(wz + 2);
    }
    const altered = map.grid.map((row, y) => y === 4 ? row.slice(0, 8) + '.' + row.slice(9) : row);
    expect(buildTerraScenery({ ...args, grid: altered }).getObjectByName(wall.name).count).toBe(2);
    expect(buildTerraScenery({ ...args, mapId: 'terra-c4' }).getObjectByName(wall.name)).toBeUndefined();
    const peer = buildTerraScenery({ ...args, coarsePointer: !coarsePointer }).getObjectByName(wall.name);
    expect([...peer.instanceMatrix.array]).toEqual([...wall.instanceMatrix.array]);
  });
});
