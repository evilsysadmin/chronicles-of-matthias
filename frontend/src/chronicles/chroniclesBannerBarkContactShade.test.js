import { describe, expect, it } from 'vitest';
import { chroniclesBannerBarkContactShade, chroniclesBranchingTrunkGeometry,
  buildTerraScenery } from './chroniclesTerraScenery.js';
import { chroniclesMapById } from './chroniclesMapCatalog.js';

describe('Banner Road baked bark contact pigments', () => {
  it('shades root contacts and inner branch collars but preserves exposed bark', () => {
    const shade = chroniclesBannerBarkContactShade;
    expect(shade(0.25, -0.5, 0)[0]).toBeCloseTo(0.8);
    expect(shade(0.25, 0, 0)).toEqual([1, 1, 1]);
    expect(shade(0.1, 0.35, 0)[0]).toBeCloseTo(0.86);
    expect(shade(0.6, 0.35, 0)).toEqual([1, 1, 1]);
    expect(shade(0.1, 0.7, 0)).toEqual([1, 1, 1]);
    for (let y = -0.55; y < 0.85; y += 0.02) {
      for (let x = -0.8; x <= 0.8; x += 0.05) {
        const c = shade(x, y, 0.1);
        expect(c.every(v => v >= 0.8 && v <= 1)).toBe(true);
      }
    }
  });

  it.each([true, false])('bakes deterministic pigments into the existing C3 trunk batch only (coarse=%s)', coarsePointer => {
    const generic = chroniclesBranchingTrunkGeometry({ coarsePointer });
    const woodland = chroniclesBranchingTrunkGeometry({ coarsePointer, woodland: true });
    const repeat = chroniclesBranchingTrunkGeometry({ coarsePointer, woodland: true });
    expect(generic.getAttribute('color')).toBeUndefined();
    expect(woodland.index.array).toEqual(generic.index.array);
    expect(woodland.getAttribute('uv').array).toEqual(generic.getAttribute('uv').array);
    const position = woodland.getAttribute('position');
    const color = woodland.getAttribute('color');
    expect(color.count).toBe(position.count);
    expect(color.array).toEqual(repeat.getAttribute('color').array);
    let roots = 0, exposed = 0;
    for (let i = 0; i < position.count; i++) {
      const expected = chroniclesBannerBarkContactShade(position.getX(i), position.getY(i), position.getZ(i));
      expect(color.getX(i)).toBeCloseTo(expected[0], 6);
      expect(color.getY(i)).toBeCloseTo(expected[1], 6);
      expect(color.getZ(i)).toBeCloseTo(expected[2], 6);
      if (color.getX(i) < 0.85) roots++;
      if (color.getX(i) === 1) exposed++;
    }
    expect(roots).toBeGreaterThan(0);
    expect(exposed).toBeGreaterThan(0);
    const map = chroniclesMapById('banner-road-first-book');
    const options = { grid: map.grid, center: { x: 10, y: 7 }, biome: map.biome, coarsePointer };
    const name = 'chronicles-terra-broadleafTrunk';
    const trunk = buildTerraScenery({ ...options, mapId: map.id }).getObjectByName(name);
    const other = buildTerraScenery({ ...options, mapId: 'terra-c4' }).getObjectByName(name);
    expect(trunk.material.vertexColors).toBe(true);
    expect(other.material.vertexColors).toBe(false);
    expect(trunk.geometry.getAttribute('color').array).toEqual(color.array);
    expect(trunk.instanceColor.count).toBe(trunk.count);
    [generic, woodland, repeat].forEach(g => g.dispose());
  });
});
