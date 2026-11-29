import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { chroniclesFallenWoodGeometry } from './chroniclesTerraScenery.js';

describe('Banner Road fallen timber contact shading', () => {
  it.each([true, false])('shades continuous bark facets without geometry changes (coarse=%s)', coarsePointer => {
    const plain = chroniclesFallenWoodGeometry({ coarsePointer });
    const log = chroniclesFallenWoodGeometry({ coarsePointer, fungi: true });
    const p = log.getAttribute('position'), c = log.getAttribute('color');
    const original = plain.getAttribute('position');
    expect(p.array.slice(0, original.array.length)).toEqual(original.array);
    const sides = coarsePointer ? 5 : 8;
    const rgb = i => new THREE.Vector3().fromBufferAttribute(c, i);
    const high = [], low = [];
    for (let i = 0; i < sides; i++) {
      const n = i * 12, next = ((i + 1) % sides) * 12;
      expect(rgb(n + 2)).toEqual(rgb(n + 3));
      expect(rgb(n + 1)).toEqual(rgb(n + 4));
      expect(rgb(n + 2)).toEqual(rgb(next));
      expect(rgb(n + 5)).toEqual(rgb(next + 1));
      for (let j = n; j < n + 6; j++) {
        const light = rgb(j).length();
        if (p.getY(j) < 0.10) low.push(light);
        if (p.getY(j) > 0.34) high.push(light);
      }
      for (let j = n + 6; j < n + 12; j++) {
        expect(rgb(j)).toEqual(new THREE.Vector3().fromBufferAttribute(plain.getAttribute('color'), j));
      }
    }
    const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
    expect(low.length).toBeGreaterThan(0);
    expect(high.length).toBeGreaterThan(0);
    expect(mean(low)).toBeLessThan(mean(high) * 0.85);
    plain.dispose();
    log.dispose();
  });
});
