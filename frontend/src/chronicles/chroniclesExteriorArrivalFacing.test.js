import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildChroniclesCampaignExterior } from './chroniclesCampaignExterior3D.js';

describe('Chronicles exterior return gate facing', () => {
  it.each([true, false])('points the rendered threshold outwards on all four edges (coarse=%s)', coarsePointer => {
    const grid = ['#####', '#...#', '#...#', '#...#', '#####'];
    const exits = [
      ['north', 2, 1, 0, -1],
      ['east', 3, 2, 1, 0],
      ['south', 2, 3, 0, 1],
      ['west', 1, 2, -1, 0],
    ];
    const content = exits.map(([id, x, y]) => ({
      id, kind: 'exit', visualType: 'exit', position: { x, y }, visible: true,
    }));
    const scene = new THREE.Scene();
    buildChroniclesCampaignExterior(scene, {
      coarsePointer,
      scenePlan: { mapId: 'banner-road', regionKind: 'wilderness',
        grid, width: 5, height: 5, center: { x: 2, y: 2 }, content },
    });
    scene.updateMatrixWorld(true);
    for (const [id, x, y, dx, dy] of exits) {
      const root = scene.getObjectByName('chronicles-campaign-content-' + id);
      expect(root).toBeTruthy();
      expect(root.position.x).toBe((x - 2) * 4);
      expect(root.position.z).toBe((y - 2) * 4);
      const world = new THREE.Vector3(0, 0, -1).transformDirection(root.matrixWorld);
      expect(world.x).toBeCloseTo(dx, 6);
      expect(world.z).toBeCloseTo(dy, 6);
      expect(world.y).toBeCloseTo(0, 6);
      expect(grid[y + dy][x + dx]).toBe('#');
      expect(grid[y - dy][x - dx]).not.toBe('#');
      expect(root.userData.chroniclesContentId).toBe(id);
    }
  });
});
