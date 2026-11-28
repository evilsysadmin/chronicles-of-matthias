import { describe, expect, it } from 'vitest';
import { chroniclesWoodlandLeafMassGeometry, chroniclesLayeredCanopyGeometry } from './chroniclesTerraScenery.js';

describe('Banner Road irregular secondary canopy contours', () => {
  it.each([true, false])('recesses different leaf masses without expanding their outer envelopes (coarse=%s)', coarsePointer => {
    const base = chroniclesWoodlandLeafMassGeometry({ coarsePointer });
    const a = chroniclesWoodlandLeafMassGeometry({ coarsePointer, lobePhase: 1.73 });
    const b = chroniclesWoodlandLeafMassGeometry({ coarsePointer, lobePhase: 3.46 });
    const p = base.getAttribute('position'), q = a.getAttribute('position'), r = b.getAttribute('position');
    expect(q.count).toBe(p.count);
    expect([...a.index.array]).toEqual([...base.index.array]);
    expect([...a.getAttribute('uv').array]).toEqual([...base.getAttribute('uv').array]);
    let varied = 0;
    for (let i = 0; i < p.count; i++) {
      const oldRadius = Math.hypot(p.getX(i), p.getZ(i));
      const newRadius = Math.hypot(q.getX(i), q.getZ(i));
      expect(q.getY(i)).toBe(p.getY(i));
      expect(newRadius).toBeLessThanOrEqual(oldRadius + 1e-6);
      expect(newRadius).toBeGreaterThanOrEqual(oldRadius * 0.87 - 1e-6);
      if (Math.abs(newRadius - Math.hypot(r.getX(i), r.getZ(i))) > 0.01) varied++;
    }
    expect(varied).toBeGreaterThan(8);
    const crown = chroniclesLayeredCanopyGeometry({ coarsePointer, woodland: true });
    expect(crown.index.count).toBe(base.index.count * (coarsePointer ? 4 : 6));
    expect([...crown.getAttribute('normal').array].every(Number.isFinite)).toBe(true);
    const original = chroniclesLayeredCanopyGeometry({ coarsePointer });
    const restored = chroniclesLayeredCanopyGeometry({ coarsePointer, woodland: false });
    expect([...original.getAttribute('position').array]).toEqual([...restored.getAttribute('position').array]);
    [base, a, b, crown, original, restored].forEach(g => g.dispose());
  });
});
