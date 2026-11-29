import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { chroniclesPixelTexture } from './chroniclesPixelTextures.js';
import { chroniclesMapById } from './chroniclesMapCatalog.js';
import { buildTerraScenery } from './chroniclesTerraScenery.js';
import { createBannerCitySkyline } from './chroniclesBannerCitySkyline.js';

describe('Banner Road pale limestone fortifications', () => {
  it('retains a small opaque continuously shaded masonry atlas with no black rock texels', () => {
    const atlas = chroniclesPixelTexture('bannerlimestone');
    expect(chroniclesPixelTexture('bannerlimestone')).toBe(atlas);
    expect(atlas).not.toBe(chroniclesPixelTexture('rock'));
    expect(atlas.image.width).toBe(64);
    expect(atlas.image.height).toBe(64);
    expect(atlas.magFilter).toBe(THREE.LinearFilter);
    expect(atlas.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    expect(atlas.wrapS).toBe(THREE.RepeatWrapping);
    const colors = new Set();
    const pixels = atlas.image.data;
    for (let i = 0; i < pixels.length; i += 4) {
      expect(pixels[i]).toBeGreaterThanOrEqual(0xa2);
      expect(pixels[i + 2]).toBeGreaterThanOrEqual(0x90);
      expect(pixels[i + 3]).toBe(255);
      colors.add((pixels[i] << 16) | (pixels[i+1] << 8) | pixels[i+2]);
    }
    expect(colors.size).toBeGreaterThan(30);
  });
  it.each([true, false])('applies masonry to both skyline parts but not natural rocks (coarse=%s)', coarsePointer => {
    const map = chroniclesMapById('banner-road-first-book');
    const center = { x: 10, y: 7 };
    const args = { grid: map.grid, center, coarsePointer, biome: map.biome, mapId: map.id };
    const scenery = buildTerraScenery(args);
    const tower = scenery.getObjectByName('chronicles-terra-bannerWatchtower');
    const skyline = createBannerCitySkyline(args);
    expect(tower.material.map.userData.chroniclesPixelArt.kind).toBe('bannerlimestone');
    expect(skyline.material.map.userData.chroniclesPixelArt.kind).toBe('bannerlimestone');
    expect(tower.material.color.getHex()).toBe(0xffffff);
    expect(tower.castShadow).toBe(false);
    expect(skyline.castShadow).toBe(false);
    const rock = scenery.getObjectByName('chronicles-terra-boulder');
    const wall = scenery.getObjectByName('chronicles-terra-bannerOldWall');
    const mineral = chroniclesPixelTexture('uplandrock');
    expect(rock.material.map).toBe(mineral);
    expect(wall.material.map).toBe(mineral);
    expect(mineral).not.toBe(tower.material.map);
    expect(mineral.magFilter).toBe(THREE.LinearFilter);
    expect(mineral.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    const generic = buildTerraScenery({ ...args, mapId: 'terra-c4' });
    expect(generic.getObjectByName(rock.name).material.map).toBe(chroniclesPixelTexture('rock'));
    // The shared weathered mineral atlas must not contain the old black
    // fissure texels; retain its opaque, muted palette.
    const p = mineral.image.data;
    for (let i = 0; i < p.length; i += 4) {
      expect(p[i]).toBeGreaterThanOrEqual(0x77);
      expect(p[i + 1]).toBeGreaterThanOrEqual(0x7b);
      expect(p[i + 2]).toBeGreaterThanOrEqual(0x70);
      expect(p[i + 3]).toBe(255);
    }
  });
});
