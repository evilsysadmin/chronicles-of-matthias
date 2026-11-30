import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { chroniclesMapById } from './chroniclesMapCatalog.js';
import { buildTerraScenery, chroniclesLayeredShrubGeometry, chroniclesBannerShrubPocket, chroniclesBannerShrubCrestPigment } from './chroniclesTerraScenery.js';

describe('Banner Road shared shrub height pigments', () => {
  it('shades only upper lobe creases and preserves roots and exposed crests', () => {
    const pocket = chroniclesBannerShrubPocket;
    for (let z = -0.8; z <= 0.8; z += 0.1) {
      const x = -0.24 - 0.22 * z;
      expect(pocket(x, -0.46, z)).toBe(0);
      expect(pocket(x, 0.20, z)).toBe(0);
      expect(pocket(x, -0.12, z)).toBeCloseTo(0.15, 8);
      expect(pocket(x - 0.35, -0.12, z)).toBeLessThan(0.01);
      for (let y = -0.7; y <= 0.4; y += 0.04) {
        expect(pocket(x, y, z)).toBeGreaterThanOrEqual(0);
        expect(pocket(x, y, z)).toBeLessThanOrEqual(0.15);
      }
    }
  });

  it('varies exposed leaf tones without tinting the soil-contact skirt', () => {
    const pigment = chroniclesBannerShrubCrestPigment;
    for (let x = -0.8; x <= 0.8; x += 0.1) {
      expect(pigment(x, -0.46, 0)).toBe(0);
      expect(pigment(x, -0.16, 0)).toBe(0);
      for (let y = -0.46; y <= 0.4; y += 0.04) {
        expect(pigment(x, y, 0.2)).toBeGreaterThanOrEqual(0);
        expect(pigment(x, y, 0.2)).toBeLessThanOrEqual(0.14);
      }
    }
    expect(pigment(Math.PI / 10.4, 0.18, 0)).toBeCloseTo(0.14, 8);
    expect(pigment(-Math.PI / 10.4, 0.18, 0)).toBeCloseTo(0, 8);
  });

  it.each([true, false])('uses a continuous bounded pigment across all lobes (coarse=%s)', coarsePointer => {
    const shrub = chroniclesLayeredShrubGeometry({ coarsePointer, woodland: true });
    const copy = chroniclesLayeredShrubGeometry({ coarsePointer, woodland: true });
    const generic = chroniclesLayeredShrubGeometry({ coarsePointer });
    const p = shrub.getAttribute('position'), c = shrub.getAttribute('color');
    const base = new THREE.Color('#d2dfd0'), crest = new THREE.Color('#fffbed');
    const leaf = new THREE.Color('#d9e3b2');
    expect(c.count).toBe(p.count);
    expect(p.count / 3).toBe(coarsePointer ? 40 : 240);
    expect(c.array).toEqual(copy.getAttribute('color').array);
    expect(generic.getAttribute('color')).toBeUndefined();
    let min = 1, max = 0, shaded = 0;
    for (let i = 0; i < p.count; i++) {
      const t = Math.max(0, Math.min(1, (p.getY(i) + 0.46) / 0.64));
      const expected = base.clone().lerp(crest, t * t * (3 - 2 * t));
      const pocket = chroniclesBannerShrubPocket(p.getX(i), p.getY(i), p.getZ(i));
      expected.r *= 1 - pocket;
      expected.g *= 1 - pocket * 0.80;
      expected.b *= 1 - pocket * 0.65;
      const h = Math.max(0, Math.min(1, (p.getY(i) + 0.16) / 0.34));
      expected.lerp(leaf, 0.14 * h * h * (3 - 2 * h)
        * (0.5 + 0.5 * Math.sin(p.getX(i) * 5.2 + p.getZ(i) * 3.1)));
      if (pocket > 0.025) shaded++;
      expect(c.getX(i)).toBeCloseTo(expected.r, 6);
      expect(c.getY(i)).toBeCloseTo(expected.g, 6);
      expect(c.getZ(i)).toBeCloseTo(expected.b, 6);
      const luma = 0.2126 * c.getX(i) + 0.7152 * c.getY(i) + 0.0722 * c.getZ(i);
      min = Math.min(min, luma);
      max = Math.max(max, luma);
    }
    expect(max - min).toBeGreaterThan(0.15);
    expect(shaded).toBeGreaterThan(0);
    [shrub, copy, generic].forEach(g => g.dispose());
  });

  it.each([true, false])('combines vertex and instance pigments in the existing bush batch (coarse=%s)', coarsePointer => {
    const map = chroniclesMapById('banner-road-first-book');
    const args = { grid: map.grid, center: { x: 10, y: 7 }, biome: map.biome, coarsePointer };
    const scene = buildTerraScenery({ ...args, mapId: map.id });
    const bush = scene.getObjectByName('chronicles-terra-bush');
    const generic = buildTerraScenery({ ...args, mapId: 'terra-c4' }).getObjectByName(bush.name);
    expect(scene.children.filter(child => child.name === bush.name)).toHaveLength(1);
    expect(bush.material.vertexColors).toBe(true);
    expect(bush.material.flatShading).toBe(false);
    expect(bush.instanceColor.count).toBe(bush.count);
    expect(bush.geometry.getAttribute('color').count).toBe(bush.geometry.getAttribute('position').count);
    expect(generic.material.vertexColors).toBe(false);
    expect(generic.geometry.getAttribute('color')).toBeUndefined();
  });
});
