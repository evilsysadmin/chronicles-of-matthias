import { describe, expect, it } from 'vitest';
import { chroniclesBannerShrubProfile } from './chroniclesTerraScenery.js';

describe('Banner Road blocked-cell shrub silhouettes', () => {
  it('varies existing horizontal footprints inward only and deterministically', () => {
    let minRatio = Infinity, maxRatio = 0;
    for (let y = 0; y < 15; y++) {
      for (let x = 0; x < 21; x++) {
        const [sx, sz] = chroniclesBannerShrubProfile(x, y);
        expect(sx).toBeGreaterThanOrEqual(0.72 - 1e-9);
        expect(sz).toBeGreaterThanOrEqual(0.74 - 1e-9);
        expect(Math.max(sx, sz)).toBeLessThanOrEqual(1 + 1e-9);
        expect(chroniclesBannerShrubProfile(x, y)).toEqual([sx, sz]);
        minRatio = Math.min(minRatio, sx / sz);
        maxRatio = Math.max(maxRatio, sx / sz);
      }
    }
    expect(minRatio).toBeLessThan(0.8);
    expect(maxRatio).toBeGreaterThan(1.25);
  });

  it('preserves authored landmark shrubs and all ineligible scenery', () => {
    for (let x = 6; x <= 13; x++) {
      expect(chroniclesBannerShrubProfile(x, 4)).toEqual([1, 1]);
    }
    expect(chroniclesBannerShrubProfile(20, 7)).toEqual([1, 1]);
    for (let y = -5; y <= 20; y++) {
      for (let x = -5; x <= 25; x++) {
        expect(chroniclesBannerShrubProfile(x, y, false)).toEqual([1, 1]);
      }
    }
  });
});
