import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { chroniclesMapById } from './chroniclesMapCatalog.js';
import { buildTerraScenery, chroniclesLayeredShrubGeometry } from './chroniclesTerraScenery.js';

describe('Banner Road shared shrub height pigments', () => {
  it.each([true, false])('uses a continuous bounded pigment across all lobes (coarse=%s)', coarsePointer => {
    const shrub = chroniclesLayeredShrubGeometry({ coarsePointer, woodland: true });
    const copy = chroniclesLayeredShrubGeometry({ coarsePointer, woodland: true });
    const generic = chroniclesLayeredShrubGeometry({ coarsePointer });
    const p = shrub.getAttribute('position'), c = shrub.getAttribute('color');
    const base = new THREE.Color('#d2dfd0'), crest = new THREE.Color('#fffbed');
    expect(c.count).toBe(p.count);
    expect(p.count / 3).toBe(coarsePointer ? 40 : 240);
    expect(c.array).toEqual(copy.getAttribute('color').array);
    expect(generic.getAttribute('color')).toBeUndefined();
    let min = 1, max = 0;
    for (let i = 0; i < p.count; i++) {
      const t = Math.max(0, Math.min(1, (p.getY(i) + 0.46) / 0.64));
      const expected = base.clone().lerp(crest, t * t * (3 - 2 * t));
      expect(c.getX(i)).toBeCloseTo(expected.r, 6);
      expect(c.getY(i)).toBeCloseTo(expected.g, 6);
      expect(c.getZ(i)).toBeCloseTo(expected.b, 6);
      const luma = 0.2126 * c.getX(i) + 0.7152 * c.getY(i) + 0.0722 * c.getZ(i);
      min = Math.min(min, luma);
      max = Math.max(max, luma);
    }
    expect(max - min).toBeGreaterThan(0.15);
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
