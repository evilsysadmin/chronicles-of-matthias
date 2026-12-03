import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { chroniclesMapById } from './chroniclesMapCatalog.js';
import { buildChroniclesCampaignExterior } from './chroniclesCampaignExterior3D.js';
import {
  chroniclesRoadsideShoulderGeometry, createBannerRoadShoulders, chroniclesBannerVergeHabitat,
  chroniclesBannerRoadBend, chroniclesBannerRoadWidthScale, padBannerRoadBendBounds,
} from './chroniclesRoadsideShoulders.js';

const map = chroniclesMapById('banner-road-first-book');
const center = { x: 10, y: 7 };
const roadCells = map.grid.flatMap((row, y) => [...row].flatMap((tile, x) =>
  tile === '.' && (x === center.x || y === center.y) ? [{ x, y }] : []));
const exposed = roadCells.flatMap(({ x, y }) =>
  [[0, 1], [1, 0], [0, -1], [-1, 0]].flatMap(([dx, dy]) =>
    map.grid[y + dy]?.[x + dx] !== undefined
      && !roadCells.some(cell => cell.x === x + dx && cell.y === y + dy)
      ? [{ x, y, dx, dy }] : []));

describe('Banner Road organic grass/earth shoulders', () => {
  it('uses continuous dry/fresh habitat rather than random tile pigments at both LODs', () => {
    const habitat = chroniclesBannerVergeHabitat;
    let min = 1, max = 0;
    for (let x = -40; x <= 40; x += 2) {
      for (let z = -28; z <= 28; z += 2) {
        const value = habitat(x, z);
        expect(value).toBeGreaterThanOrEqual(0.05 - 1e-9);
        expect(value).toBeLessThanOrEqual(0.95 + 1e-9);
        expect(Math.abs(value - habitat(x + 4, z))).toBeLessThan(0.24);
        expect(Math.abs(value - habitat(x, z + 4))).toBeLessThan(0.19);
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
    }
    expect(max - min).toBeGreaterThan(0.7);
    const args = { grid: map.grid, roadCells, center };
    const desktop = createBannerRoadShoulders(args);
    const mobile = createBannerRoadShoulders({ ...args, coarsePointer: true });
    expect([...desktop.instanceColor.array]).toEqual([...mobile.instanceColor.array]);
    const matrix = new THREE.Matrix4(), actual = new THREE.Color();
    const fresh = new THREE.Color('#dce9d3'), dry = new THREE.Color('#f3e5cb');
    const hexes = new Set();
    const scale = new THREE.Vector3();
    const freshDepths = [], dryDepths = [];
    expect(desktop.instanceMatrix.array).toEqual(mobile.instanceMatrix.array);
    for (let i = 0; i < desktop.count; i++) {
      desktop.getMatrixAt(i, matrix);
      desktop.getColorAt(i, actual);
      const dryness = habitat(matrix.elements[12], matrix.elements[14]);
      scale.setFromMatrixScale(matrix);
      const baseDepth = 0.80 + 0.34 * 0.75 * (1 - dryness);
      expect(scale.z).toBeGreaterThanOrEqual(baseDepth - 1e-6);
      expect(scale.z).toBeLessThanOrEqual(baseDepth + 0.34 * 0.25 + 1e-6);
      if (dryness < 0.30) freshDepths.push(scale.z);
      if (dryness > 0.70) dryDepths.push(scale.z);
      const expected = fresh.clone().lerp(dry, dryness);
      expect(actual.r).toBeCloseTo(expected.r, 6);
      expect(actual.g).toBeCloseTo(expected.g, 6);
      expect(actual.b).toBeCloseTo(expected.b, 6);
      hexes.add(actual.getHex());
    }
    expect(hexes.size).toBeGreaterThan(8);
    expect(freshDepths.length).toBeGreaterThan(0);
    expect(dryDepths.length).toBeGreaterThan(0);
    expect(Math.min(...freshDepths)).toBeGreaterThan(Math.max(...dryDepths));
  });

  it('dresses only outer paved edges and never creates a wall or collider', () => {
    const args = { grid: map.grid, roadCells, center };
    const full = createBannerRoadShoulders(args);
    const mobile = createBannerRoadShoulders({ ...args, coarsePointer: true });
    const again = createBannerRoadShoulders(args);
    expect(full).toBeInstanceOf(THREE.InstancedMesh);
    expect(full.count).toBe(exposed.length);
    expect(mobile.count).toBe(exposed.length);
    expect(full.count).toBeGreaterThan(25);
    expect(full.name).toBe('chronicles-banner-road-shoulders');
    expect(full.material.vertexColors).toBe(true);
    expect(full.material.transparent).toBe(true);
    expect(full.material.forceSinglePass).toBe(true);
    expect(full.material.depthWrite).toBe(false);
    expect(full.castShadow).toBe(false);
    expect(full.instanceColor.count).toBe(full.count);

    const m = new THREE.Matrix4();
    const twin = new THREE.Matrix4();
    const tint = new THREE.Color();
    const sameTint = new THREE.Color();
    const mapped = new Set();
    for (let i = 0; i < full.count; i += 1) {
      full.getMatrixAt(i, m);
      again.getMatrixAt(i, twin);
      expect(m.elements).toEqual(twin.elements);
      full.getColorAt(i, tint);
      again.getColorAt(i, sameTint);
      expect(tint.getHex()).toBe(sameTint.getHex());
      const matching = exposed.filter(({ x, y, dx, dy }) => {
        const side = (x === center.x && y !== center.y && dx !== 0)
          || (y === center.y && x !== center.x && dy !== 0);
        const edge = side ? 1.34 : 2.02;
        return Math.abs(m.elements[12] - ((x - center.x) * 4 + dx * edge)) < 0.001
          && Math.abs(m.elements[14] - ((y - center.y) * 4 + dy * edge)) < 0.001;
      });
      expect(matching).toHaveLength(1);
      const e = matching[0];
      mapped.add(e.x + ',' + e.y + ':' + e.dx + ',' + e.dy);
      expect(map.grid[e.y][e.x]).toBe('.');
      expect(roadCells.some(r => r.x === e.x + e.dx && r.y === e.y + e.dy)).toBe(false);
    }
    expect(mapped.size).toBe(exposed.length);
    // Paving ends 1.32m from the straight centreline; 1.34m shoulder
    // offsets let moss begin at the edge while keeping the walkable lane.
    expect(full.geometry.boundingBox.min.z).toBeGreaterThan(-0.12);
    expect(full.geometry.boundingBox.min.z).toBeLessThan(-0.095);
    expect(mobile.geometry.boundingBox.max.y).toBeLessThan(0.25);
    // The visible dirt tread must have a ragged, thin surface-level fringe,
    // not just moss triangles buried below its top. The raised road's top
    // is 0.0245m; 0.085 - 0.052 = 0.033m at these shoulder instances.
    for (const [mesh, count] of [[full, 8], [mobile, 4]]) {
      const positions = mesh.geometry.getAttribute('position');
      const tipDepths = [];
      let aprons = 0;
      for (let i = 0; i < positions.count; i += 3) {
        if (![0, 1, 2].every(k => Math.abs(positions.getY(i + k) - 0.085) < 1e-5)) continue;
        aprons += 1;
        const xs = [positions.getX(i), positions.getX(i + 1), positions.getX(i + 2)];
        expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(count === 4 ? 0.51 : 0.26);
        tipDepths.push(Math.min(positions.getZ(i), positions.getZ(i + 1), positions.getZ(i + 2)));
      }
      expect(aprons).toBe(count);
      expect(tipDepths.every(depth => depth < -0.06 && depth > -0.12)).toBe(true);
      expect(new Set(tipDepths.map(depth => Math.round(depth * 100))).size).toBeGreaterThan(2);
      const matrix = new THREE.Matrix4();
      mesh.getMatrixAt(0, matrix);
      expect(matrix.elements[13] + 0.085).toBeGreaterThan(0.0245);
      expect(matrix.elements[13] + 0.085).toBeLessThan(0.045);
    }
  });

  it.each([true, false])('aligns four terminal shoulders with the real end of the narrow road (coarse=%s)', coarsePointer => {
    const mesh = createBannerRoadShoulders({ grid: map.grid, roadCells, center, coarsePointer });
    const positions = mesh.geometry.getAttribute('position');
    const m = new THREE.Matrix4(), world = new THREE.Vector3();
    let terminalCount = 0;
    for (const [i, edge] of exposed.entries()) {
      const { x, y, dx, dy } = edge;
      const terminal = (x === center.x && y !== center.y && dy !== 0)
        || (y === center.y && x !== center.x && dx !== 0);
      if (!terminal) continue;
      terminalCount++;
      mesh.getMatrixAt(i, m);
      const cx = (x - center.x) * 4, cz = (y - center.y) * 4;
      expect((m.elements[12] - cx) * dx + (m.elements[14] - cz) * dy).toBeCloseTo(2.02, 5);
      for (let v = 0; v < positions.count; v++) {
        world.fromBufferAttribute(positions, v).applyMatrix4(m);
        const lateral = Math.abs((world.x - cx) * dy - (world.z - cz) * dx);
        const longitudinal = (world.x - cx) * dx + (world.z - cz) * dy;
        expect(lateral).toBeLessThan(1.32);
        expect(longitudinal).toBeGreaterThan(1.88);
      }
    }
    expect(terminalCount).toBe(4);
  });

  it('has low bounded terrain patches, faint moss intrusion and a lighter touch model', () => {
    const desktop = chroniclesRoadsideShoulderGeometry();
    const touch = chroniclesRoadsideShoulderGeometry({ coarsePointer: true });
    const restored = chroniclesRoadsideShoulderGeometry();
    const p = desktop.getAttribute('position');
    expect(p.count).toBeGreaterThan(touch.getAttribute('position').count);
    expect(p.count).toBeLessThanOrEqual(100);
    expect(desktop.getAttribute('color').count).toBe(p.count);
    expect(p.count).toBeLessThanOrEqual(100);
    // Each existing blade/moss shape plus ONE additional dirt-edge tongue
    // fits in the same shared batch without lifting the mobile polygon cost.
    expect(touch.getAttribute('position').count).toBeLessThanOrEqual(50);
    expect(desktop.boundingBox.min.x).toBeGreaterThan(-1.85);
    expect(desktop.boundingBox.max.x).toBeLessThan(1.85);
    expect(desktop.boundingBox.min.z).toBeGreaterThan(-0.12);
    expect(desktop.boundingBox.min.z).toBeLessThan(-0.095);
    expect(desktop.boundingBox.max.z).toBeGreaterThan(0.55);
    expect(desktop.boundingBox.max.z).toBeLessThan(0.75);
    expect(desktop.boundingBox.min.y).toBeGreaterThanOrEqual(0);
    expect(desktop.boundingBox.max.y).toBeLessThan(0.25);
    expect([...restored.getAttribute('position').array]).toEqual([...p.array]);
    for (const coord of p.array) expect(Number.isFinite(coord)).toBe(true);
    [desktop, touch, restored].forEach(g => g.dispose());
  });

  it.each([true, false])('alternates broad and slender leaf tips at both LODs (coarse=%s)', coarsePointer => {
    const geometry = chroniclesRoadsideShoulderGeometry({ coarsePointer });
    const positions = geometry.getAttribute('position');
    const count = coarsePointer ? 4 : 8;
    const widths = [], rakes = [];
    for (let i = 1; i < count; i += 2) {
      const base = i * 12 + 9;
      const left = positions.getX(base), right = positions.getX(base + 1);
      widths.push(right - left);
      expect(right - left).toBeCloseTo(i % 4 === 1 ? 0.090 : 0.036, 6);
      const colors = geometry.getAttribute('color');
      const root = new THREE.Color().fromArray(colors.array, base * 4);
      const rootRight = new THREE.Color().fromArray(colors.array, (base + 1) * 4);
      const tip = new THREE.Color().fromArray(colors.array, (base + 2) * 4);
      const leaf = new THREE.Color(['#637e44', '#78884e', '#50693b', '#829461'][(i + 2) % 4]);
      const loam = new THREE.Color(['#857754', '#706747'][i % 2]);
      const expectedRoot = leaf.clone().lerp(loam, 0.25).multiplyScalar(0.78);
      const expectedTip = leaf.clone().lerp(new THREE.Color('#aab982'), 0.22);
      expect(root.toArray()).toEqual(rootRight.toArray());
      for (const channel of ['r', 'g', 'b']) {
        expect(root[channel]).toBeCloseTo(expectedRoot[channel], 6);
        expect(tip[channel]).toBeCloseTo(expectedTip[channel], 6);
      }
      expect(tip.g).toBeGreaterThan(root.g);
      expect(colors.getW(base)).toBe(1);
      expect(colors.getW(base + 2)).toBe(1);
      rakes.push(positions.getX(base + 2) - (left + right) / 2);
      expect(positions.getY(base + 2)).toBeGreaterThan(0.15);
      expect(positions.getY(base + 2)).toBeLessThan(0.24);
    }
    expect(Math.max(...widths) - Math.min(...widths)).toBeGreaterThan(0.05);
    expect(rakes.some(rake => rake < 0)).toBe(true);
    expect(rakes.some(rake => rake > 0)).toBe(true);
    expect(positions.count).toBe(count * 12);
    geometry.dispose();
  });

  it.each([true, false])('staggers interior clumps while preserving anchored tile ends (coarse=%s)', coarsePointer => {
    const geometry = chroniclesRoadsideShoulderGeometry({ coarsePointer });
    const positions = geometry.getAttribute('position');
    const count = coarsePointer ? 4 : 8;
    const spacing = 3.68 / count;
    const centers = [], widths = [];
    for (let i = 0; i < count; i++) {
      const left = positions.getX(i * 12);
      const right = positions.getX(i * 12 + 2);
      centers.push((left + right) / 2);
      widths.push((right - left) / 2);
      const nominal = ((i + 0.5) / count - 0.5) * 3.68;
      const end = i === 0 || i === count - 1;
      if (end) expect(centers[i]).toBeCloseTo(nominal, 6);
      else {
        expect(Math.abs(centers[i] - nominal)).toBeLessThan(spacing * 0.09 + 1e-6);
        expect(widths[i]).toBeGreaterThanOrEqual(spacing * 0.32 - 1e-6);
        expect(widths[i]).toBeLessThanOrEqual(spacing * 0.40 + 1e-6);
      }
      if (i > 0) expect(left).toBeGreaterThan(centers[i - 1] + widths[i - 1]);
    }
    expect(centers.slice(1).some((x, i) => Math.abs(x - centers[i] - spacing) > 0.001)).toBe(true);
    expect(positions.count).toBe(count * 12);
    geometry.dispose();
  });

  it.each([true, false])('blends the verge into dirt without adding triangles (coarse=%s)', (coarsePointer) => {
    const geometry = chroniclesRoadsideShoulderGeometry({ coarsePointer });
    const colors = geometry.getAttribute('color');
    const count = coarsePointer ? 4 : 8;
    const at = index => [colors.getX(index), colors.getY(index), colors.getZ(index)];
    expect(colors.count).toBe(count * 12);
    expect(colors.itemSize).toBe(4);
    for (let i = 0; i < count; i += 1) {
      const start = i * 12;
      // Both ground triangles share exactly the same vertex colours.
      expect(at(start)).toEqual(at(start + 3));
      expect(at(start + 1)).toEqual(at(start + 5));
      expect(at(start)).toEqual(at(start + 2));
      expect(at(start + 1)).toEqual(at(start + 4));
      // Soil-to-grass and apron-to-tread gradients are real and bounded.
      expect(at(start)).not.toEqual(at(start + 1));
      expect(at(start + 6)).toEqual(at(start + 7));
      expect(at(start + 6)).not.toEqual(at(start + 8));
      // The new apron retains 60% of its original colour difference from
      // the tread, measured in linear RGB, rather than painting a hard edge.
      const aprons = ['#858168', '#7b805c', '#837b5e', '#7c8060'];
      const original = new THREE.Color(aprons[(i * 5 + 1) % aprons.length]).toArray();
      const tip = at(start + 8);
      const distance = (a, b) => Math.hypot(...a.map((v, j) => v - b[j]));
      expect(distance(at(start + 6), tip) / distance(original, tip)).toBeCloseTo(0.60, 5);
      if (i % 2 === 0) {
        const oldMoss = new THREE.Color(aprons[(i + 1) % aprons.length]).toArray();
        expect(distance(at(start + 9), tip) / distance(oldMoss, tip)).toBeCloseTo(0.65, 5);
        // Keep the original corner and soften the other two differently.
        const palette = ['#637e44', '#78884e', '#50693b', '#829461', '#857754', '#706747'];
        const patchShade = new THREE.Color(palette[[0, 4, 2, 1, 5, 3][i % 6]]).toArray();
        const base = at(start + 9);
        const expectedContact = base.map((v, j) => v * 0.82 + patchShade[j] * 0.18);
        for (let j = 0; j < 3; j++) {
          expect(at(start + 10)[j]).toBeCloseTo(expectedContact[j], 6);
          expect(at(start + 11)[j]).toBeCloseTo(base[j] * 0.65 + tip[j] * 0.35, 6);
        }
        expect(distance(at(start + 11), tip) / distance(base, tip)).toBeCloseTo(0.65, 5);
      }
      // Preserve solid contact and fade only the flat polygon edges.
      const cover = 0.5 + 0.5 * Math.sin(i * 1.73 + 0.8);
      const contact = 0.69 + 0.16 * cover;
      const fringe = 0.58 + 0.20 * cover;
      expect(colors.getW(start)).toBeCloseTo(contact, 6);
      expect(colors.getW(start + 1)).toBe(0);
      expect(colors.getW(start + 2)).toBeCloseTo(contact, 6);
      expect(colors.getW(start + 3)).toBeCloseTo(contact, 6);
      expect(colors.getW(start + 4)).toBe(0);
      expect(colors.getW(start + 5)).toBe(0);
      expect(colors.getW(start + 6)).toBeCloseTo(fringe, 6);
      expect(colors.getW(start + 7)).toBeCloseTo(fringe, 6);
      expect(colors.getW(start + 8)).toBe(0);
      if (i % 2) {
        expect(colors.getW(start + 11)).toBe(1);
      } else {
        const mossCoverage = 0.72 + 0.28 * cover;
        expect(colors.getW(start + 9)).toBeCloseTo(0.45 * mossCoverage, 6);
        expect(colors.getW(start + 10)).toBeCloseTo(0.65 * mossCoverage, 6);
        expect(colors.getW(start + 11)).toBeCloseTo(0.45 * mossCoverage, 6);
        expect(colors.getW(start + 10)).toBeLessThanOrEqual(0.65);
      }
    }
    for (const value of colors.array) {
      expect(Number.isFinite(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
    geometry.dispose();
  });

  it.each([true, false])('varies contact opacity while keeping shared edges seamless (coarse=%s)', coarsePointer => {
    const geometry = chroniclesRoadsideShoulderGeometry({ coarsePointer });
    const copy = chroniclesRoadsideShoulderGeometry({ coarsePointer });
    const colors = geometry.getAttribute('color');
    const contacts = [], fringes = [];
    for (let i = 0; i < (coarsePointer ? 4 : 8); i++) {
      const start = i * 12;
      const a = colors.getW(start), f = colors.getW(start + 6);
      contacts.push(a);
      fringes.push(f);
      expect(a).toBeGreaterThanOrEqual(0.69 - 1e-6);
      expect(a).toBeLessThanOrEqual(0.85 + 1e-6);
      expect(f).toBeGreaterThanOrEqual(0.58 - 1e-6);
      expect(f).toBeLessThanOrEqual(0.78 + 1e-6);
      expect(colors.getW(start + 3)).toBe(a);
      expect(colors.getW(start + 2)).toBe(a);
      expect(colors.getW(start + 7)).toBe(f);
      expect(colors.getW(start + 8)).toBe(0);
    }
    expect(Math.max(...contacts) - Math.min(...contacts)).toBeGreaterThan(0.10);
    expect(Math.max(...fringes) - Math.min(...fringes)).toBeGreaterThan(0.13);
    expect(colors.array).toEqual(copy.getAttribute('color').array);
    geometry.dispose();
    copy.dispose();
  });

  it.each([true, false])('uses diverse meadow and soil pigments along the verge (coarse=%s)', coarsePointer => {
    const geometry = chroniclesRoadsideShoulderGeometry({ coarsePointer });
    const colors = geometry.getAttribute('color');
    const count = coarsePointer ? 4 : 8;
    const outer = Array.from({ length: count }, (_, i) => {
      const index = i * 12 + 1;
      return [colors.getX(index), colors.getY(index), colors.getZ(index)];
    });
    expect(new Set(outer.map(rgb => rgb.map(n => n.toFixed(5)).join(','))).size)
      .toBe(coarsePointer ? 4 : 6);
    expect(outer.some(([r, g]) => r > g)).toBe(true);
    expect(outer.some(([r, g]) => g > r)).toBe(true);
    geometry.dispose();
  });

  it.each([true, false])('keeps every shader-deformed road and shoulder vertex inside CPU culling bounds (coarse=%s)', coarsePointer => {
    const scene = new THREE.Scene();
    buildChroniclesCampaignExterior(scene, { coarsePointer, scenePlan: {
      id: map.id, mapId: map.id, regionKind: 'wilderness', biome: map.biome,
      grid: map.grid, width: map.grid[0].length, height: map.grid.length,
      center, content: [], scenery: [],
    } });
    for (const name of ['chronicles-campaign-road', 'chronicles-banner-road-shoulders']) {
      const mesh = scene.getObjectByName(name);
      expect(mesh.frustumCulled).toBe(true);
      expect(mesh.boundingBox).toBeInstanceOf(THREE.Box3);
      expect(mesh.boundingSphere).toBeInstanceOf(THREE.Sphere);
      const box = mesh.boundingBox.clone(), sphere = mesh.boundingSphere.clone();
      const p = mesh.geometry.getAttribute('position');
      const matrix = new THREE.Matrix4(), v = new THREE.Vector3();
      let count = 0, moved = 0, maxOverflow = 0;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        for (let j = 0; j < p.count; j++) {
          v.fromBufferAttribute(p, j).applyMatrix4(matrix);
          const northSouth = Math.abs(v.z) > Math.abs(v.x);
          const along = northSouth ? v.z : v.x;
          const across = northSouth ? v.x : v.z;
          const phase = northSouth ? 0 : 1.4;
          const displacement = chroniclesBannerRoadBend(along, phase)
            + across * (chroniclesBannerRoadWidthScale(along, phase) - 1);
          if (northSouth) v.x += displacement;
          else v.z += displacement;
          if (Math.abs(displacement) > 0.01) moved++;
          maxOverflow = Math.max(maxOverflow, box.distanceToPoint(v),
            v.distanceTo(sphere.center) - sphere.radius);
          count++;
        }
      }
      expect(count).toBeGreaterThan(0);
      expect(moved).toBeGreaterThan(0);
      expect(maxOverflow).toBeLessThan(1e-5);
      const pad = padBannerRoadBendBounds(mesh);
      expect(pad).toBeGreaterThan(0.24);
      expect(pad).toBeLessThan(0.65);
      expect(mesh.boundingBox.equals(box)).toBe(true);
      expect(mesh.boundingSphere.equals(sphere)).toBe(true);
    }
  });

  it('adds one visual-only batch to Banner Road, not settlements or other biomes', () => {
    const plan = { id: map.id, mapId: map.id, regionKind: 'wilderness', biome: map.biome,
      width: map.grid[0].length, height: map.grid.length,
      grid: map.grid, center, content: [], scenery: [] };
    const build = scenePlan => {
      const scene = new THREE.Scene();
      buildChroniclesCampaignExterior(scene, { scenePlan });
      return scene;
    };
    const main = build(plan);
    const edge = main.getObjectByName('chronicles-banner-road-shoulders');
    const road = main.getObjectByName('chronicles-campaign-road');
    expect(edge).toBeInstanceOf(THREE.InstancedMesh);
    expect(road).toBeInstanceOf(THREE.InstancedMesh);
    expect(road.count).toBe(roadCells.length);
    expect(main.children.filter(m => m.name === 'chronicles-banner-road-shoulders')).toHaveLength(1);
    const matrix = new THREE.Matrix4();
    const northSouth = roadCells.findIndex(c => c.x === center.x && c.y === center.y + 1);
    const eastWest = roadCells.findIndex(c => c.x === center.x + 1 && c.y === center.y);
    const crossing = roadCells.findIndex(c => c.x === center.x && c.y === center.y);
    for (const index of [northSouth, eastWest, crossing]) {
      expect(index).toBeGreaterThanOrEqual(0);
    }
    road.getMatrixAt(northSouth, matrix);
    expect(matrix.elements[0] * road.geometry.parameters.width).toBeCloseTo(2.64, 4);
    road.getMatrixAt(eastWest, matrix);
    expect(matrix.elements[10] * road.geometry.parameters.depth).toBeCloseTo(2.64, 4);
    road.getMatrixAt(crossing, matrix);
    // Unlike the old town cobbles, joined compacted-earth tiles have no
    // 8cm mortar gap; the crossing remains a full 4m-wide walkable junction.
    expect(matrix.elements[0] * road.geometry.parameters.width).toBeCloseTo(4, 4);
    expect(matrix.elements[10] * road.geometry.parameters.depth).toBeCloseTo(4, 4);
    const other = build({ ...plan, mapId: 'terra-c4' });
    const originalRoad = other.getObjectByName('chronicles-campaign-road');
    originalRoad.getMatrixAt(northSouth, matrix);
    // Generic Terra dirt paths now share the readable narrow trail width,
    // but do NOT acquire the authored Banner Road grass/soil shoulder batch.
    expect(matrix.elements[0] * originalRoad.geometry.parameters.width)
      .toBeCloseTo(2.64, 4);
    expect(other.getObjectByName('chronicles-banner-road-shoulders')).toBeUndefined();
    expect(build({ ...plan, regionKind: 'settlement' })
      .getObjectByName('chronicles-banner-road-shoulders')).toBeUndefined();
  });
});
