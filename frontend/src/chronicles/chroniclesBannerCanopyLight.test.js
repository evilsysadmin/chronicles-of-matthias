import { describe, expect, it } from 'vitest';
import { chroniclesBannerCanopyLight, chroniclesLayeredCanopyGeometry } from './chroniclesTerraScenery.js';

describe('Banner Road leaf transmission and pocket occlusion', () => {
  it('keeps shaded leaves readable while warming exposed crown tips', () => {
    const pocket = chroniclesBannerCanopyLight(-0.55, -0.4);
    const tip = chroniclesBannerCanopyLight(0.95, 0.95);
    expect(tip.bounce).toBeCloseTo(0.145);
    expect(pocket.bounce).toBeCloseTo(0.035);
    expect(pocket.occlusion).toBeCloseTo(0.065);
    expect(tip.occlusion).toBe(0);
    const lowTip = chroniclesBannerCanopyLight(-0.55, 0.95);
    expect(lowTip.bounce).toBeCloseTo(0.1195, 6);
    expect(lowTip.occlusion).toBe(0);
    // Compare to the original response over the entire height/exposure
    // domain: lift only exposed lower leaves, never alter pocket shade.
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const y = -0.55 + 1.5 * t;
      const h = t * t * (3 - 2 * t);
      for (let j = 0; j <= 20; j++) {
        const u = j / 20;
        const outward = 0.05 + 0.8 * u;
        const e = u * u * (3 - 2 * u);
        const old = 0.035 + 0.11 * e * (0.45 + 0.55 * h);
        const actual = chroniclesBannerCanopyLight(y, outward);
        expect(actual.bounce - old).toBeCloseTo(0.035 * e * (1 - h), 8);
        expect(actual.occlusion).toBeCloseTo(0.065 * (1 - e) * (1 - 0.65 * h), 8);
      }
    }
    for (let y = -1.2; y <= 1.2; y += 0.1) {
      for (let normal = -1; normal <= 1; normal += 0.1) {
        const light = chroniclesBannerCanopyLight(y, normal);
        expect(light.bounce).toBeGreaterThanOrEqual(0.035);
        expect(light.bounce).toBeLessThan(0.146);
        expect(light.occlusion).toBeGreaterThanOrEqual(0);
        expect(light.occlusion).toBeLessThan(0.066);
      }
    }
  });
  it.each([true, false])('preserves existing canopy topology and bounded pigments (coarse=%s)', coarsePointer => {
    const crown = chroniclesLayeredCanopyGeometry({ coarsePointer, woodland: true });
    const copy = chroniclesLayeredCanopyGeometry({ coarsePointer, woodland: true });
    const p = crown.getAttribute('position'), c = crown.getAttribute('color');
    expect(c.count).toBe(p.count);
    expect(crown.getAttribute('uv').count).toBe(p.count);
    expect([...c.array]).toEqual([...copy.getAttribute('color').array]);
    expect([...c.array].every(x => Number.isFinite(x) && x > 0.25 && x <= 1)).toBe(true);
    expect([...crown.index.array]).toEqual([...copy.index.array]);
    let upper = 0, lower = 0, upperN = 0, lowerN = 0;
    for (let i = 0; i < p.count; i++) {
      const luma = 0.2126 * c.getX(i) + 0.7152 * c.getY(i) + 0.0722 * c.getZ(i);
      if (p.getY(i) > 0.65) { upper += luma; upperN++; }
      if (p.getY(i) < -0.25) { lower += luma; lowerN++; }
    }
    expect(upperN).toBeGreaterThan(0);
    expect(lowerN).toBeGreaterThan(0);
    expect(upper / upperN).toBeGreaterThan(lower / lowerN);
    crown.dispose();
    copy.dispose();
  });
});
