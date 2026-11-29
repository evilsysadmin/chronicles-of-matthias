import { describe, expect, it } from 'vitest';
import { chroniclesBannerLitterPigment } from './chroniclesTerraScenery.js';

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
