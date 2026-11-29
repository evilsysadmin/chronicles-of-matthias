import { describe, expect, it } from 'vitest';
import { chroniclesBannerCanopyClusterLift, chroniclesLayeredCanopyGeometry } from './chroniclesTerraScenery.js';

describe('Banner Road exposed lower leaf clusters', () => {
  it('lifts irregular exposed underside patches, not deep pockets or crown tops', () => {
    const lift = chroniclesBannerCanopyClusterLift;
    let min = 1, max = 0;
    for (let x = -1.2; x <= 1.2; x += 0.05) {
      for (let z = -1.2; z <= 1.2; z += 0.05) {
        const value = lift(x, -0.3, z, 0.9);
        expect(value).toBeGreaterThanOrEqual(0.045 - 1e-9);
        expect(value).toBeLessThanOrEqual(0.195 + 1e-9);
        expect(lift(x, 0.65, z, 0.9)).toBe(0);
        expect(lift(x, -0.3, z, -0.15)).toBe(0);
        expect(lift(x, -0.3, z, 0.9)).toBe(value);
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
    }
    expect(max - min).toBeGreaterThan(0.12);
  });
  it.each([true, false])('keeps the existing crown budget and deterministic vertex pigments (coarse=%s)', coarsePointer => {
    const a = chroniclesLayeredCanopyGeometry({ coarsePointer, woodland: true });
    const b = chroniclesLayeredCanopyGeometry({ coarsePointer, woodland: true });
    expect(a.index.count / 3).toBe(coarsePointer ? 144 : 480);
    expect(a.getAttribute('position').array).toEqual(b.getAttribute('position').array);
    expect(a.getAttribute('color').array).toEqual(b.getAttribute('color').array);
    expect([...a.getAttribute('color').array].every(v => Number.isFinite(v) && v > 0.25 && v <= 1)).toBe(true);
    a.dispose();
    b.dispose();
  });
});
