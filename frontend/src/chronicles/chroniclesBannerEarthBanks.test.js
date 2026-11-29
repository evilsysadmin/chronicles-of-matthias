import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { chroniclesMapById } from './chroniclesMapCatalog.js';
import { buildChroniclesCampaignExterior } from './chroniclesCampaignExterior3D.js';
import { createBannerEarthBanks } from './chroniclesBannerEarthBanks.js';

describe('Banner Road blocked woodland earth banks', () => {
  it.each([true, false])('shares the terrain material and stays entirely in blocked cells (coarse=%s)', coarsePointer => {
    const map = chroniclesMapById('banner-road-first-book');
    const center = { x: 10, y: 7 };
    const plan = { mapId: map.id, biome: map.biome, regionKind: map.regionKind,
      grid: map.grid, center, width: 21, height: 15, content: [], scenery: [] };
    const scene = new THREE.Scene();
    buildChroniclesCampaignExterior(scene, { scenePlan: plan, coarsePointer });
    const terrain = scene.getObjectByName('chronicles-campaign-terrain');
    const banks = scene.getObjectByName('chronicles-banner-earth-banks');
    expect(banks).toBeInstanceOf(THREE.Mesh);
    expect(banks.material).toBe(terrain.material);
    expect(banks.castShadow).toBe(false);
    expect(banks.receiveShadow).toBe(true);
    const geometry = banks.geometry;
    expect(geometry.index.count / 3).toBe(coarsePointer ? 120 : 300);
    const pos = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
    const normals = geometry.getAttribute('normal');
    const colors = geometry.getAttribute('color');
    const surface = terrain.position.y + terrain.geometry.parameters.height / 2;
    let rim = 0, lowerSlope = 0, crest = 0;
    const slopeColors = [], crestColors = [];
    expect(geometry.boundingBox.max.y).toBeGreaterThan(0.45);
    expect(geometry.boundingBox.max.y).toBeLessThan(0.91);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const gx = Math.round(x / 4 + center.x), gy = Math.round(z / 4 + center.y);
      expect(gy).toBe(4);
      expect(map.grid[gy][gx]).toBe('#');
      expect(uv.getX(i)).toBeCloseTo(x / terrain.geometry.parameters.width + 0.5, 6);
      expect(uv.getY(i)).toBeCloseTo(0.5 - z / terrain.geometry.parameters.depth, 6);
      expect(normals.getY(i)).toBeGreaterThan(0);
      const rise = pos.getY(i) - surface + 0.02;
      const r = colors.getX(i), g = colors.getY(i), b = colors.getZ(i);
      expect(r).toBeGreaterThanOrEqual(0.76 - 1e-6);
      expect(b).toBeLessThanOrEqual(1);
      expect(g).toBeGreaterThanOrEqual(r - 1e-6);
      expect(b).toBeGreaterThanOrEqual(g - 1e-6);
      if (rise < 0.020001) {
        expect(r).toBeCloseTo(1, 6);
        rim++;
      }
      if (rise >= 0.20 && rise <= 0.32) {
        lowerSlope++;
        slopeColors.push(r);
      }
      if (rise >= 0.48) {
        crest++;
        crestColors.push(r);
      }
    }
    expect(rim).toBeGreaterThan(0);
    expect(lowerSlope).toBeGreaterThan(0);
    expect(crest).toBeGreaterThan(0);
    expect(Math.min(...crestColors)).toBeGreaterThan(Math.max(...slopeColors));
    scene.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 4, -12), new THREE.Vector3(0, -1, 0));
    expect(ray.intersectObject(banks, false)).toHaveLength(0);
    expect(ray.intersectObject(terrain, false)[0].point.y).toBeCloseTo(-0.065, 5);
    ray.ray.origin.x = -6;
    expect(ray.intersectObject(banks, false)[0].point.y).toBeGreaterThan(0.2);
    const changed = map.grid.map((row, y) => y === 4 ? row.slice(0, 9) + '.' + row.slice(10) : row);
    expect(createBannerEarthBanks({ grid: changed, center, terrain, coarsePointer })).toBeNull();
    const other = new THREE.Scene();
    buildChroniclesCampaignExterior(other, { scenePlan: { ...plan, mapId: 'terra-c4' }, coarsePointer });
    expect(other.getObjectByName(banks.name)).toBeUndefined();
  });
});
