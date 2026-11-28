import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { chroniclesMapById } from './chroniclesMapCatalog.js';
import { createBannerCitySkyline } from './chroniclesBannerCitySkyline.js';
import { buildChroniclesCampaignExterior } from './chroniclesCampaignExterior3D.js';

describe('Banner Road distant Swordhaven skyline', () => {
  it.each([true, false])('keeps the secondary architecture in one off-grid mesh (coarse=%s)', coarsePointer => {
    const map = chroniclesMapById('banner-road-first-book');
    const center = { x: 10, y: 7 };
    const args = { grid: map.grid, center, coarsePointer };
    const skyline = createBannerCitySkyline(args);
    const copy = createBannerCitySkyline(args);
    const g = skyline.geometry, pos = g.getAttribute('position');
    expect(g.index.count / 3).toBe(coarsePointer ? 232 : 280);
    expect(g.getAttribute('uv').count).toBe(pos.count);
    expect(g.getAttribute('color').count).toBe(pos.count);
    expect([...pos.array]).toEqual([...copy.geometry.getAttribute('position').array]);
    expect([...g.getAttribute('normal').array].every(Number.isFinite)).toBe(true);
    expect(skyline.castShadow).toBe(false);
    expect(skyline.receiveShadow).toBe(false);
    skyline.updateMatrixWorld(true);
    const bounds = g.boundingBox.clone().applyMatrix4(skyline.matrixWorld);
    expect(bounds.max.z).toBeLessThan(-38);
    expect(bounds.min.z).toBeGreaterThan(-42);
    expect(bounds.max.y).toBeCloseTo(15, 5);
    expect(bounds.min.y).toBeLessThan(0);
    expect(bounds.max.x).toBeLessThan(10);
    expect(bounds.min.x).toBeGreaterThan(-10);
    const closed = map.grid.map((row, y) => y === 1 ? row.slice(0, 10) + '#' + row.slice(11) : row);
    expect(createBannerCitySkyline({ ...args, grid: closed })).toBeNull();
  });

  it.each([true, false])('preserves the taller central landmark and isolates the city silhouette (coarse=%s)', coarsePointer => {
    const map = chroniclesMapById('banner-road-first-book');
    const plan = { mapId: map.id, biome: map.biome, regionKind: map.regionKind,
      grid: map.grid, center: { x: 10, y: 7 }, width: 21, height: 15, content: [] };
    const scene = new THREE.Scene();
    buildChroniclesCampaignExterior(scene, { scenePlan: plan, coarsePointer });
    const skyline = scene.getObjectByName('chronicles-banner-swordhaven-skyline');
    const tower = scene.getObjectByName('chronicles-terra-bannerWatchtower');
    expect(skyline).toBeInstanceOf(THREE.Mesh);
    expect(tower.count).toBe(1);
    const matrix = new THREE.Matrix4();
    tower.getMatrixAt(0, matrix);
    const towerBounds = tower.geometry.boundingBox.clone().applyMatrix4(matrix);
    expect(towerBounds.max.y).toBeGreaterThan(skyline.geometry.boundingBox.max.y + 3);
    expect(towerBounds.getCenter(new THREE.Vector3()).z).toBeGreaterThan(skyline.position.z);
    const other = new THREE.Scene();
    buildChroniclesCampaignExterior(other, { scenePlan: { ...plan, mapId: 'terra-c4' }, coarsePointer });
    expect(other.getObjectByName(skyline.name)).toBeUndefined();
  });
});
