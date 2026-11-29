import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildChroniclesCampaignExterior } from './chroniclesCampaignExterior3D.js';
import { chroniclesMapById } from './chroniclesMapCatalog.js';

describe('Exterior gateway arrival clearance', () => {
  it.each([true, false])('sets perimeter art behind the arrival eye without moving its interaction cell (coarse=%s)', coarsePointer => {
    const grid = ['#####', '#...#', '#...#', '#...#', '#####'];
    const scene = new THREE.Scene();
    const content = [
      { id: 'boundary', kind: 'exit', position: { x: 2, y: 1 }, visible: true },
      { id: 'interior', kind: 'exit', position: { x: 2, y: 2 }, visible: true },
    ];
    buildChroniclesCampaignExterior(scene, { coarsePointer, scenePlan: {
      mapId: 'banner-road', regionKind: 'wilderness',
      grid, width: 5, height: 5, center: { x: 2, y: 2 }, content,
    } });
    const boundary = scene.getObjectByName('chronicles-campaign-content-boundary');
    const interior = scene.getObjectByName('chronicles-campaign-content-interior');
    expect(boundary.position.toArray()).toEqual([0, 0, -4]);
    expect(interior.position.toArray()).toEqual([0, 0, 0]);
    expect(boundary.children.length).toBeGreaterThan(0);
    expect(boundary.children.length).toBe(interior.children.length);
    for (let i = 0; i < boundary.children.length; i++) {
      const a = boundary.children[i], b = interior.children[i];
      expect(a.name).toBe(b.name);
      expect(a.position.x).toBe(b.position.x);
      expect(a.position.y).toBe(b.position.y);
      expect(a.position.z).toBeCloseTo(b.position.z - 2, 6);
    }
    scene.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(boundary);
    // Facing south on arrival, the entire trail marker is behind the eye.
    expect(bounds.max.z).toBeLessThan(boundary.position.z - 1);
    expect(boundary.userData.chroniclesContentId).toBe('boundary');
  });

  it('does not double the existing sealed city approach offset', () => {
    const map = chroniclesMapById('banner-road-first-book');
    const exit = map.exits.find(e => e.id === 'to-first-book-swordhaven');
    const scene = new THREE.Scene();
    buildChroniclesCampaignExterior(scene, { coarsePointer: true, scenePlan: {
      mapId: map.id, regionKind: map.regionKind, biome: map.biome,
      grid: map.grid, width: map.grid[0].length, height: map.grid.length,
      center: { x: 10, y: 1 },
      content: [{ ...exit, position: { x: exit.x, y: exit.y }, visible: true }],
    } });
    const gate = scene.getObjectByName('chronicles-campaign-content-' + exit.id);
    const fortification = gate.getObjectByName('chronicles-exit-city-approach-fortification');
    expect(gate.position.toArray()).toEqual([0, 0, 0]);
    expect(fortification.position.z).toBe(-2);
  });
});
