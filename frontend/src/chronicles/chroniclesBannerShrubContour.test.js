import { describe, expect, it } from 'vitest';
import { chroniclesBannerShrubContour, chroniclesLayeredShrubGeometry,
  chroniclesOrganicCanopyGeometry } from './chroniclesTerraScenery.js';

describe('Banner Road scalloped shrub silhouettes', () => {
  it('preserves the grounded skirt and makes only bounded inward recesses', () => {
    let low = 1, high = 0, minLift = Infinity, maxLift = 0;
    for (let x = -1.2; x <= 1.2; x += 0.1) {
      for (let z = -1.2; z <= 1.2; z += 0.1) {
        expect(chroniclesBannerShrubContour(x, -0.5, z)).toEqual([x, -0.5, z]);
        const [px, py, pz] = chroniclesBannerShrubContour(x, 0.14, z);
        expect(py - 0.14).toBeGreaterThanOrEqual(0.077 - 1e-8);
        expect(py - 0.14).toBeLessThanOrEqual(0.22 + 1e-8);
        minLift = Math.min(minLift, py - 0.14);
        maxLift = Math.max(maxLift, py - 0.14);
        const middle = chroniclesBannerShrubContour(x, -0.16, z)[1];
        // Mid-shoulder lift is bounded and the crest rises more.
        expect(middle + 0.16).toBeGreaterThan(0);
        expect(middle + 0.16).toBeLessThan(py - 0.14);
        const radius = Math.hypot(x, z);
        if (radius < 0.01) continue;
        const ratio = Math.hypot(px, pz) / radius;
        expect(ratio).toBeGreaterThanOrEqual(0.76 - 1e-8);
        expect(ratio).toBeLessThanOrEqual(1 + 1e-8);
        low = Math.min(low, ratio);
        high = Math.max(high, ratio);
      }
    }
    expect(high - low).toBeGreaterThan(0.20);
    expect(maxLift - minLift).toBeGreaterThan(0.12);
  });

  it.each([true, false])('reuses the exact original shrub topology and soil contact (coarse=%s)', coarsePointer => {
    const shrub = chroniclesLayeredShrubGeometry({ coarsePointer, woodland: true });
    const repeat = chroniclesLayeredShrubGeometry({ coarsePointer, woodland: true });
    const generic = chroniclesLayeredShrubGeometry({ coarsePointer });
    const source = chroniclesOrganicCanopyGeometry({ coarsePointer, shrub: true });
    const lobes = [
      [[0.04, -0.24, -0.02], [0.83, 0.49, 0.72]],
      [[-0.46, -0.31, 0.16], [0.58, 0.43, 0.56]],
      ...(!coarsePointer ? [[[0.41, -0.29, -0.28], [0.57, 0.41, 0.54]]] : []),
    ];
    const p = shrub.getAttribute('position'), uv = shrub.getAttribute('uv');
    const count = source.getAttribute('position').count;
    expect(p.count).toBe(count * lobes.length);
    expect(p.count / 3).toBe(coarsePointer ? 40 : 240);
    expect(p.array).toEqual(repeat.getAttribute('position').array);
    expect(p.count).toBe(generic.getAttribute('position').count);
    expect(shrub.getAttribute('color').count).toBe(p.count);
    expect(generic.getAttribute('color')).toBeUndefined();
    let changed = 0, grounded = 0;
    lobes.forEach(([offset, scale], lobe) => {
      const piece = source.clone().scale(...scale).translate(...offset);
      const original = piece.getAttribute('position');
      for (let j = 0; j < count; j++) {
        const i = lobe * count + j;
        const x = original.getX(j), y = original.getY(j), z = original.getZ(j);
        const [px, py, pz] = chroniclesBannerShrubContour(x, y, z);
        expect(p.getX(i)).toBeCloseTo(px, 6);
        expect(p.getY(i)).toBeCloseTo(py, 6);
        expect(py - y).toBeGreaterThanOrEqual(0);
        expect(py - y).toBeLessThanOrEqual(0.22 + 1e-8);
        expect(p.getZ(i)).toBeCloseTo(pz, 6);
        expect(uv.getX(i)).toBe(piece.getAttribute('uv').getX(j));
        expect(uv.getY(i)).toBe(piece.getAttribute('uv').getY(j));
        if (Math.hypot(px - x, pz - z) > 0.01) changed++;
        if (y <= -0.46) {
          expect(p.getY(i)).toBe(y);
          expect(p.getX(i)).toBe(x);
          expect(p.getZ(i)).toBe(z);
          grounded++;
        }
      }
      piece.dispose();
    });
    expect(changed).toBeGreaterThan(8);
    expect(grounded).toBeGreaterThan(0);
    [source, shrub, repeat, generic].forEach(g => g.dispose());
  });
});
