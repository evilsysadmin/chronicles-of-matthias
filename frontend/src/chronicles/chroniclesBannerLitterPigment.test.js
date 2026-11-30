import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { chroniclesBannerLitterPigment, chroniclesBannerLitterTint } from './chroniclesTerraScenery.js';

describe('Banner Road coherent leaf litter pigments', () => {
  it('keeps every palette index reachable while bounding the seeded variation', () => {
    const indices = new Set();
    for (let y = 0; y < 15; y++) {
      for (let x = 0; x < 21; x++) {
        const low = chroniclesBannerLitterPigment(x, y, 0);
        const high = chroniclesBannerLitterPigment(x, y, 1);
        expect(low).toBeGreaterThanOrEqual(-1e-9);
        expect(high).toBeLessThanOrEqual(1 + 1e-9);
        expect(high - low).toBeCloseTo(0.20, 8);
        expect(chroniclesBannerLitterPigment(x, y, -1)).toBe(low);
        expect(chroniclesBannerLitterPigment(x, y, 2)).toBe(high);
        indices.add(Math.min(3, Math.floor(chroniclesBannerLitterPigment(x, y, 0.5) * 4)));
      }
    }
    expect(indices.size).toBe(4);
  });

  it.each([
    ['#a9b79b', '#a7b9a2', '#bebc9e', '#b4c6aa'],
    ['#d7c6a0', '#cdd6b0', '#e2d9b9', '#e0dec3'],
  ].map(palette => [palette]))('interpolates the actual zone palette continuously (%j)', colors => {
    const palette = colors.map(hex => new THREE.Color(hex));
    const tint = new THREE.Color();
    const seen = new Set();
    let previous;
    for (let i = 0; i <= 300; i++) {
      const t = i / 300;
      const level = t * 3, lower = Math.floor(level);
      const expected = palette[lower].clone().lerp(palette[Math.min(3, lower + 1)], level - lower);
      expect(chroniclesBannerLitterTint(palette, t, tint)).toBe(tint);
      for (const channel of ['r', 'g', 'b']) expect(tint[channel]).toBeCloseTo(expected[channel], 8);
      if (previous) {
        expect(Math.abs(tint.r - previous.r) + Math.abs(tint.g - previous.g)
          + Math.abs(tint.b - previous.b)).toBeLessThan(0.01);
      }
      seen.add(tint.getHex());
      previous = tint.clone();
    }
    expect(seen.size).toBeGreaterThan(15);
    expect(chroniclesBannerLitterTint(palette, -1)).toEqual(palette[0]);
    expect(chroniclesBannerLitterTint(palette, 2)).toEqual(palette[3]);
  });

  it('changes smoothly across nearby roots and remains deterministic', () => {
    for (let y = 0; y < 15; y++) {
      for (let x = 0; x < 21; x++) {
        const a = chroniclesBannerLitterPigment(x, y, 0.4);
        expect(a).toBe(chroniclesBannerLitterPigment(x, y, 0.4));
        expect(Math.abs(a - chroniclesBannerLitterPigment(x + 1, y, 0.4))).toBeLessThan(0.14);
        expect(Math.abs(a - chroniclesBannerLitterPigment(x, y + 1, 0.4))).toBeLessThan(0.14);
      }
    }
  });
});
