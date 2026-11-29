import { describe, expect, it } from 'vitest';
import { chroniclesBannerMeadowColony } from './chroniclesTerraScenery.js';

describe('Banner Road meadow colonies', () => {
  it('groups nearby slots without expanding their original footprint', () => {
    for (let x = 1; x < 20; x++) {
      for (let y = 1; y < 14; y++) {
        const a = chroniclesBannerMeadowColony(x, y, -1.35, -1.35, 0.8);
        const b = chroniclesBannerMeadowColony(x, y, 1.35, 1.35, 0.8);
        expect(a.every(v => Math.abs(v) <= 1.35)).toBe(true);
        expect(b.every(v => Math.abs(v) <= 1.35)).toBe(true);
        expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeCloseTo(Math.hypot(2.7, 2.7) * (1 - 0.14 - 0.24 * 0.8), 6);
        expect(chroniclesBannerMeadowColony(x, y, -1.35, -1.35, 0.8)).toEqual(a);
      }
    }
  });
  it('varies the colony nucleus coherently and makes denser colonies more compact', () => {
    const center = chroniclesBannerMeadowColony(7, 5, 0, 0, 0.8);
    const next = chroniclesBannerMeadowColony(8, 5, 0, 0, 0.8);
    expect(center).not.toEqual(next);
    expect(Math.hypot(next[0] - center[0], next[1] - center[1])).toBeLessThan(0.2);
    const span = cover => {
      const a = chroniclesBannerMeadowColony(7, 5, -1, -1, cover);
      const b = chroniclesBannerMeadowColony(7, 5, 1, 1, cover);
      return Math.hypot(b[0] - a[0], b[1] - a[1]);
    };
    expect(span(1)).toBeLessThan(span(0));
    expect(span(-1)).toBe(span(0));
    expect(span(2)).toBe(span(1));
  });
});
