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
    expect(g.index.count / 3).toBe(coarsePointer ? 364 : 412);
    expect(g.getAttribute('uv').count).toBe(pos.count);
    // The first 24 vertices are the curtain-wall box. Its masonry must
    // repeat in world units rather than stretch once across an 18.4m face.
    const uv = g.getAttribute('uv'), normals = g.getAttribute('normal');
    for (let i = 0; i < 24; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (Math.abs(normals.getY(i)) > 0.5) {
        expect(uv.getX(i)).toBeCloseTo(x / 4, 6);
        expect(uv.getY(i)).toBeCloseTo(-z / 4, 6);
      } else {
        expect(uv.getX(i)).toBeCloseTo(
          (Math.abs(normals.getX(i)) > 0.5 ? z : x) / 4, 6);
        expect(uv.getY(i)).toBeCloseTo(y / 4, 6);
      }
    }
    expect(Math.max(...uv.array)).toBeGreaterThan(2);
    expect([...uv.array]).toEqual([...copy.geometry.getAttribute('uv').array]);
    // Merlons also share the absolute vertical phase of the curtain wall.
    for (let i = 24; i < 48; i++) {
      if (Math.abs(normals.getY(i)) < 0.5) {
        expect(uv.getY(i)).toBeCloseTo(pos.getY(i) / 4, 6);
      }
    }
    // Roofs fit the rectangular cornices with restrained eaves on both axes.
    const referenceCone = new THREE.ConeGeometry(1, 1, 4);
    const roofVertices = referenceCone.getAttribute('position').count;
    referenceCone.dispose();
    let roofStart = (1 + (coarsePointer ? 9 : 13)) * 24 + 48;
    for (const [x, height, rise, width, depth] of [
      [-7.4, 11.6, 3.0, 3.58, 3.16], [7.9, 12.4, 2.6, 3.48, 3.06],
    ]) {
      const bounds = new THREE.Box3();
      for (let i = roofStart; i < roofStart + roofVertices; i++) {
        bounds.expandByPoint(new THREE.Vector3().fromBufferAttribute(pos, i));
      }
      expect(bounds.min.x).toBeCloseTo(x - width / 2, 5);
      expect(bounds.max.x).toBeCloseTo(x + width / 2, 5);
      expect(bounds.min.z).toBeCloseTo(-depth / 2, 5);
      expect(bounds.max.z).toBeCloseTo(depth / 2, 5);
      expect(bounds.min.y).toBeCloseTo(height, 5);
      expect(bounds.max.y).toBeCloseTo(height + rise, 5);
      expect(width).toBeGreaterThan(3.34);
      expect(depth).toBeGreaterThan(2.94);
      roofStart += roofVertices + 4 * 24; // two slits and next tower's two boxes
    }
    // Four shallow piers project from, and remain embedded in, the wall.
    const bandStart = pos.count - 2 * 24;
    const slitStart = bandStart - 4 * 24;
    const copingStart = slitStart - 24;
    const pierStart = copingStart - 4 * 24;
    for (const [j, x] of [-4.8, -2.4, 2.4, 4.8].entries()) {
      const bounds = new THREE.Box3();
      for (let i = pierStart + j * 24; i < pierStart + (j + 1) * 24; i++) {
        bounds.expandByPoint(new THREE.Vector3().fromBufferAttribute(pos, i));
        if (Math.abs(normals.getY(i)) < 0.5) {
          expect(uv.getY(i)).toBeCloseTo(pos.getY(i) / 4, 6);
        }
      }
      expect(bounds.getCenter(new THREE.Vector3()).x).toBeCloseTo(x, 5);
      expect(bounds.min.z).toBeLessThan(0.85);
      expect(bounds.max.z).toBeGreaterThan(0.85);
      expect(bounds.max.z).toBeCloseTo(1.18, 5);
      expect(bounds.max.y).toBeCloseTo(6.5, 5);
      expect(bounds.min.y).toBeCloseTo(-0.2, 5);
    }
    // The coping spans the curtain and seats the merlons, with a small
    // projection on either side and the same masonry UV scale.
    const coping = new THREE.Box3();
    for (let i = copingStart; i < slitStart; i++) {
      coping.expandByPoint(new THREE.Vector3().fromBufferAttribute(pos, i));
      if (Math.abs(normals.getY(i)) < 0.5) {
        expect(uv.getY(i)).toBeCloseTo(pos.getY(i) / 4, 6);
      }
    }
    expect(coping.min.x).toBeCloseTo(-9.26, 5);
    expect(coping.max.x).toBeCloseTo(9.26, 5);
    expect(coping.min.y).toBeCloseTo(7.83, 5);
    expect(coping.max.y).toBeCloseTo(8.09, 5);
    expect(coping.min.z).toBeCloseTo(-0.38, 5);
    expect(coping.max.z).toBeCloseTo(0.98, 5);
    // The four defensive slit silhouettes sit between piers and below
    // the coping. Their fronts remain visible on the road-facing wall.
    for (const [j, x] of [-3.6, -1.2, 1.2, 3.6].entries()) {
      const bounds = new THREE.Box3();
      for (let i = slitStart + j * 24; i < slitStart + (j + 1) * 24; i++) {
        bounds.expandByPoint(new THREE.Vector3().fromBufferAttribute(pos, i));
      }
      expect(bounds.getCenter(new THREE.Vector3()).x).toBeCloseTo(x, 5);
      expect(bounds.min.y).toBeCloseTo(6.66, 5);
      expect(bounds.max.y).toBeCloseTo(7.44, 5);
      expect(bounds.min.z).toBeLessThan(0.85);
      expect(bounds.max.z).toBeGreaterThan(0.85);
    }
    // Stringcourses wrap the existing shafts without increasing their
    // overall roof envelope; identical masonry UVs avoid stretched bands.
    for (const [j, x] of [-7.4, 7.9].entries()) {
      const bounds = new THREE.Box3();
      for (let i = bandStart + j * 24; i < bandStart + (j + 1) * 24; i++) {
        bounds.expandByPoint(new THREE.Vector3().fromBufferAttribute(pos, i));
        if (Math.abs(normals.getY(i)) < 0.5) {
          expect(uv.getY(i)).toBeCloseTo(pos.getY(i) / 4, 6);
        }
      }
      expect(bounds.min.x).toBeCloseTo(x - 1.62, 5);
      expect(bounds.max.x).toBeCloseTo(x + 1.62, 5);
      expect(bounds.min.z).toBeCloseTo(-1.42, 5);
      expect(bounds.max.z).toBeCloseTo(1.42, 5);
      expect(bounds.min.y).toBeCloseTo(8.77, 5);
      expect(bounds.max.y).toBeCloseTo(8.95, 5);
    }
    expect(g.getAttribute('color').count).toBe(pos.count);
    const colors = g.getAttribute('color');
    expect(colors.array).toEqual(copy.geometry.getAttribute('color').array);
    const mist = new THREE.Color('#d8e1e0');
    // Curtain wall, battlements and the final arrow slit use their own
    // original pigments. The same absolute-height field crosses all parts.
    const samples = [[0, 24, '#9c9e94'], [24, 48, '#c2c0b0'],
      [pierStart - 24, pierStart, '#515b60'], [pierStart, copingStart, '#b0aa99'], [copingStart, slitStart, '#bdb8a8'], [slitStart, bandStart, '#515b60'], [bandStart, pos.count, '#c6c2b0']];
    for (const [start, end, hex] of samples) {
      const original = new THREE.Color(hex);
      for (let i = start; i < end; i++) {
        const height = Math.max(0, Math.min(1, pos.getY(i) / 12));
        const weight = 0.18 - 0.10 * height * height * (3 - 2 * height);
        const expected = original.clone().lerp(mist, weight);
        expect(colors.getX(i)).toBeCloseTo(expected.r, 6);
        expect(colors.getY(i)).toBeCloseTo(expected.g, 6);
        expect(colors.getZ(i)).toBeCloseTo(expected.b, 6);
      }
    }
    const wall = Array.from({ length: 24 }, (_, i) => i);
    const base = wall.reduce((a, b) => pos.getY(a) < pos.getY(b) ? a : b);
    const top = wall.reduce((a, b) => pos.getY(a) > pos.getY(b) ? a : b);
    expect(colors.getZ(base)).toBeGreaterThan(colors.getZ(top));
    // Keep dark arrow slits clearly distinct from surrounding masonry.
    expect(colors.getX(pierStart - 1)).toBeLessThan(colors.getX(top) * 0.60);
    expect(colors.getX(slitStart)).toBeLessThan(colors.getX(top) * 0.65);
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
