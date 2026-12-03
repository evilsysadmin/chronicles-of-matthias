import * as THREE from 'three';
import { createChroniclesTownRainPuddles } from './chroniclesTownRainPavement.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { settlementHouseBlocks, settlementHouseFacing } from './chroniclesSettlementLayout.js';
import {
  addSwordhavenClouds, buildSwordhavenFountain, buildSwordhavenHouse, buildSwordhavenTree, createSwordhavenMaterials,
  createSwordhavenSkyDome, swordhavenGrassTexture, swordhavenSurfaceTexture, swordhavenSurfaceNormalTexture,
} from './chroniclesSwordhaven3D.js';
import { chroniclesPixelTexture } from './chroniclesPixelTextures.js';
import { createBannerRoadShoulders, applyBannerRoadBend, padBannerRoadBendBounds } from './chroniclesRoadsideShoulders.js';
import { applyBannerMeadowSurface } from './chroniclesBannerMeadowSurface.js';
import { createBannerEarthBanks } from './chroniclesBannerEarthBanks.js';
import { createBannerCitySkyline } from './chroniclesBannerCitySkyline.js';
import { buildChroniclesEnemyVisual } from '../chroniclesEnemyVisualRegistry.js';
import { buildChroniclesSpriteBillboard, chroniclesHasSpriteBillboard } from './chroniclesSpriteBillboards.js';
import { buildChroniclesTownNoticeBoard } from './chroniclesTownNoticeBoard3D.js';
import { dressSwordhavenStreetWindows } from './chroniclesSwordhavenStreetDressing.js';
import { dressSwordhavenAlleyLaundry } from './chroniclesSwordhavenAlleyLaundry.js';
import { dressSwordhavenTieredFountain } from './chroniclesSwordhavenFountainArt.js';
import { dressSwordhavenRoofRuns, dressSwordhavenRoofChimneys, swordhavenRoofRise } from './chroniclesSwordhavenRoofTrim.js';
import { dressSwordhavenDormers } from './chroniclesSwordhavenDormers.js';
import { TERRA_SCENERY_MARGIN, buildTerraScenery, chroniclesTerraSceneryBiomes } from './chroniclesTerraScenery.js';
import { chroniclesMapById } from './chroniclesMapCatalog.js';
import { buildChroniclesExteriorExit, buildChroniclesTownGateVista, buildChroniclesTownWallOpening, chroniclesExteriorExitKind, chroniclesTownWallPassage } from './chroniclesExteriorExitArt.js';

// File-authored exterior topology: no independent collision map or invisible
// decorative blockers. Impassable cells alone own boulders/low walls; every
// roadway slab lies flush on an already-walkable authored tile.
const CELL = 4;
const material = (color, opts = {}) => new THREE.MeshStandardMaterial({
  color, roughness: 0.94, metalness: 0.02, ...opts,
});
function gridToWorld(x, y, center) {
  return [(x - center.x) * CELL, (y - center.y) * CELL];
}

function visibleRoadCells(scenePlan, center) {
  const saved = scenePlan?.landscape?.roadCells;
  if (Array.isArray(saved)) return saved.filter(p => p && Number.isInteger(p.x) && Number.isInteger(p.y));
  // Swordhaven's new wards are winding streets, not two straight axes.
  // Cobble every authored walkable cell with the SAME instanced road mesh:
  // no independent obstacle mask and no extra draw calls per alley.
  // Explicit landscape.roadCells above still takes precedence.
  // Other maps keep their existing main-axis fallback.
  const swordhavenStreets = scenePlan.mapId === 'swordhaven-first-book'
    && scenePlan.regionKind === 'settlement';
  const out = [];
  (scenePlan.grid || []).forEach((row, y) => {
    [...row].forEach((tile, x) => {
      if (tile !== '#'
        && (swordhavenStreets || x === center.x || y === center.y)
      ) out.push({ x, y });
    });
  });
  return out;
}

// Draw a handful of windowed timber fronts on existing blocked street walls.
// The wall grid remains the ONLY collision source; these shallow details sit
// entirely inside its solid cells. All frames and panes share two instanced
// meshes, not dozens of per-house objects or lights.
// Street-front decoration shares one deterministic face list so windows and
// timber framing cannot drift onto solid interiors or invent colliders.
function settlementStreetFacingFaces({ grid, blocked, zones }) {
  const validZones = (Array.isArray(zones) ? zones : []).filter(zone =>
    zone?.style === 'timber-windows'
    && [zone.minX, zone.maxX, zone.minY, zone.maxY].every(Number.isInteger)
    && zone.minX <= zone.maxX && zone.minY <= zone.maxY);
  if (!validZones.length) return [];
  const directions = [
    { dx: 0, dy: 1, yaw: 0 },
    { dx: 1, dy: 0, yaw: Math.PI / 2 },
    { dx: 0, dy: -1, yaw: Math.PI },
    { dx: -1, dy: 0, yaw: -Math.PI / 2 },
  ];
  const faces = [];
  for (const { x, y } of blocked) {
    if (!validZones.some(zone =>
      x >= zone.minX && x <= zone.maxX && y >= zone.minY && y <= zone.maxY)) continue;
    for (const direction of directions) {
      if (grid[y + direction.dy]?.[x + direction.dx] === '.') {
        faces.push({ x, y, ...direction });
      }
    }
  }
  return faces;
}

// One instanced frame owns the complete window silhouette: a projecting sill,
// leaded-glass dividers and open timber shutters with diagonal braces.
// Merge once rather than adding per-window meshes/draw calls. Every detail
// stays inside the impassable 4m cell (never over the walking lane).
function settlementWindowFrameGeometry() {
  const frame = new THREE.BoxGeometry(1.32, 0.84, 0.022);
  const sill = new THREE.BoxGeometry(1.46, 0.10, 0.030);
  sill.translate(0, -0.46, 0.010);
  const mullion = new THREE.BoxGeometry(0.048, 0.52, 0.008);
  mullion.translate(0, 0.02, 0.022);
  const transom = new THREE.BoxGeometry(0.77, 0.045, 0.008);
  transom.translate(0, 0.02, 0.022);
  const parts = [frame, sill, mullion, transom];
  // Three separated planks read as real open shutters even on a phone.
  // Their diagonal braces sit just proud of the wood, still inside the wall
  // cell. All eight additions reuse the existing frame draw call.
  for (const side of [-1, 1]) {
    for (const y of [-0.235, 0, 0.235]) {
      const plank = new THREE.BoxGeometry(0.25, 0.22, 0.020);
      plank.translate(side * 0.87, y, 0.010);
      parts.push(plank);
    }
    const brace = new THREE.BoxGeometry(0.060, 0.67, 0.008);
    brace.rotateZ(side * 0.22);
    brace.translate(side * 0.87, 0, 0.021);
    parts.push(brace);
  }
  const geometry = mergeGeometries(parts, false);
  parts.forEach(part => part.dispose());
  if (!geometry) throw new Error('Swordhaven window frame geometry could not be merged');
  return geometry;
}

function addSettlementStreetFacades(town, {
  grid, blocked, center, zones, wallHeight = 1.6, swordhavenWindows = false,
}) {
  // Windows alternate along the block; timber beams cover every street edge.
  const facades = settlementStreetFacingFaces({ grid, blocked, zones })
    .filter(({ x, y }) => (x + y) % 2 === 0);
  if (!facades.length) return;
  // Two levels on tall authored houses, with the original single window
  // preserved for older settlements. Still just two instanced draw calls.
  const storeys = wallHeight >= 4 ? [2.15, 4.45] : [0.96];
  const count = facades.length * storeys.length;
  const frames = new THREE.InstancedMesh(
    settlementWindowFrameGeometry(),
    material(0x78533b),
    count,
  );
  const panes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.77, 0.52, 0.014),
    material(swordhavenWindows ? 0xffffff : 0x34444b, { metalness: 0.07, roughness: 0.8 }),
    count,
  );
  // Tinted oak and leaded glass make the terrace look inhabited without
  // duplicate shutters, new glass materials, emissive lights or draw calls.
  // Most panes remain blue-grey, with a few subdued amber reflections.
  // Colour is determined by authored wall coordinates, never per load.
  const oakTints = [0xffffff, 0xddcbb3, 0xc0a58d];
  const glassTints = [0x34444b, 0x445760, 0x58707a, 0x947553];
  const oak = new THREE.Color();
  const glass = new THREE.Color();
  const dummy = new THREE.Object3D();
  // A few deterministic, occupied windows get a warm inner glow at night.
  // One batched pane layer keeps the original blue-grey glass and leadwork,
  // adds no point lights and needs no individual window updates.
  const litWindowMatrices = [];
  facades.forEach(({ x, y, dx, dy, yaw }, faceIndex) => {
    const [wx, wz] = gridToWorld(x, y, center);
    dummy.rotation.y = yaw;
    storeys.forEach((windowY, storeyIndex) => {
      const index = faceIndex * storeys.length + storeyIndex;
      dummy.position.set(wx + dx * 1.972, windowY, wz + dy * 1.972);
      dummy.updateMatrix();
      frames.setMatrixAt(index, dummy.matrix);
      if (swordhavenWindows) {
        frames.setColorAt(index, oak.setHex(oakTints[(Math.floor(x / 3) + y + storeyIndex) % 3]));
      }
      dummy.position.set(wx + dx * 1.988, windowY + 0.02, wz + dy * 1.988);
      dummy.updateMatrix();
      panes.setMatrixAt(index, dummy.matrix);
      if (swordhavenWindows) {
        const tone = (x * 3 + y * 5 + storeyIndex * 2) % 7;
        panes.setColorAt(index, glass.setHex(glassTints[tone === 0 ? 3 : tone % 3]));
        if ((x * 17 + y * 11 + storeyIndex * 3) % 7 === 0) {
          // Only 0.003 m proud of the existing leaded pane, still inside
          // its authored solid wall tile (outward depth < 2.0 m).
          dummy.position.set(wx + dx * 1.997, windowY + 0.02, wz + dy * 1.997);
          dummy.updateMatrix();
          litWindowMatrices.push(dummy.matrix.clone());
        }
      }
    });
  });
  frames.instanceMatrix.needsUpdate = true;
  panes.instanceMatrix.needsUpdate = true;
  if (frames.instanceColor) frames.instanceColor.needsUpdate = true;
  if (panes.instanceColor) panes.instanceColor.needsUpdate = true;
  frames.name = 'chronicles-town-street-window-frames';
  panes.name = 'chronicles-town-street-window-panes';
  frames.castShadow = false;
  panes.castShadow = false;
  town.add(frames, panes);
  if (litWindowMatrices.length) {
    // A single transparent BasicMaterial batch: visible warm interiors at
    // dusk/night without globally changing all glass or creating GPU lights.
    const glow = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.62, 0.40, 0.003),
      new THREE.MeshBasicMaterial({
        color: 0xffcd7d, transparent: true, opacity: 0,
        toneMapped: false, depthWrite: false,
      }),
      litWindowMatrices.length,
    );
    litWindowMatrices.forEach((matrix, index) => glow.setMatrixAt(index, matrix));
    glow.instanceMatrix.needsUpdate = true;
    glow.name = 'chronicles-town-street-window-night-glow';
    glow.visible = false;
    glow.castShadow = false;
    glow.receiveShadow = false;
    glow.frustumCulled = false; // Instanced windows span distant alleys.
    glow.userData.chroniclesDecorativeOnly = true;
    town.add(glow);
  }
}

// Make long medieval facades read as TWO inhabited storeys instead of a
// single monotonous wall. The existing oak band at 3.25m separates muted,
// weathered ground-floor limewash from paler upper-floor plaster. Both floors
// share ONE instanced mesh, the original stucco atlas, and the same world
// face depth: no extra draw call, light, collision or walkable obstruction.
function addSettlementPlasterFrontages(town, { grid, blocked, center, zones, wallHeight }) {
  if (wallHeight < 4) return;
  const faces = settlementStreetFacingFaces({ grid, blocked, zones });
  if (!faces.length) return;
  // Keep the real masonry plinth below 0.29m and parapet above wallHeight
  // - 0.25m visible. The oak storey beam covers the 3.18–3.33m seam.
  const seam = 3.25;
  const layers = [
    { bottom: 0.29, top: seam - 0.07 },
    { bottom: seam + 0.08, top: wallHeight - 0.25 },
  ];
  const panels = new THREE.InstancedMesh(
    new THREE.BoxGeometry(CELL * 0.935, 1, 0.012),
    material(0xffffff, {
      map: swordhavenSurfaceTexture('stucco'),
      normalMap: swordhavenSurfaceNormalTexture('stucco'),
      normalScale: new THREE.Vector2(0.64, 0.64), roughness: 0.97,
    }),
    faces.length * layers.length,
  );
  const dummy = new THREE.Object3D();
  const groundLime = [
    new THREE.Color('#c6b398'),
    new THREE.Color('#b9a68e'),
    new THREE.Color('#d1bda4'),
    new THREE.Color('#b5b9ac'), // weathered cool limestone house
    new THREE.Color('#c9aa91'), // warm ochre limewash
  ];
  const upperLime = [
    new THREE.Color('#e5d4b9'),
    new THREE.Color('#d8c6af'),
    new THREE.Color('#ecdbc3'),
    new THREE.Color('#dce1d2'),
    new THREE.Color('#e4c5ae'),
  ];
  faces.forEach(({ x, y, dx, dy, yaw }, i) => {
    const [wx, wz] = gridToWorld(x, y, center);
    const houseShade = (Math.floor(x / 3) + Math.floor(y / 2)) % groundLime.length;
    for (const [floor, { bottom, top }] of layers.entries()) {
      const index = i * layers.length + floor;
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, top - bottom, 1);
      dummy.position.set(wx + dx * 1.974, (bottom + top) / 2, wz + dy * 1.974);
      dummy.updateMatrix();
      panels.setMatrixAt(index, dummy.matrix);
      panels.setColorAt(index, (floor === 0 ? groundLime : upperLime)[houseShade]);
    }
  });
  panels.instanceMatrix.needsUpdate = true;
  panels.instanceColor.needsUpdate = true;
  panels.name = 'chronicles-town-street-limewash-fronts';
  panels.castShadow = false;
  panels.receiveShadow = true;
  panels.userData.chroniclesDecorativeOnly = true;
  town.add(panels);
}

// Low-cost half-timbered framing turns high masonry street blockers into
// recognizable house fronts. Continuous storey beams and upright timbers sit
// on the solid side of every authored street-facing wall. Two shared batches,
// never a mesh per facade, and no geometry touches the walkable floor.
function addSettlementTimberFrontages(town, {
  grid, blocked, center, zones, wallHeight, lanterns = [], upperTrusses = false,
}) {
  if (wallHeight < 4) return;
  const faces = settlementStreetFacingFaces({ grid, blocked, zones });
  if (!faces.length) return;
  // Wherever two street-facing walls meet, reinforce their common corner.
  // Reuse the upright InstancedMesh rather than creating a draw call per turn.
  const byCell = new Map();
  for (const face of faces) {
    const key = face.x + ',' + face.y;
    if (!byCell.has(key)) byCell.set(key, []);
    byCell.get(key).push(face);
  }
  const cornerJoints = [];
  for (const cellFaces of byCell.values()) {
    for (let i = 0; i < cellFaces.length; i += 1) {
      for (let j = i + 1; j < cellFaces.length; j += 1) {
        const a = cellFaces[i];
        const b = cellFaces[j];
        if (a.dx * b.dx + a.dy * b.dy !== 0) continue;
        cornerJoints.push({
          x: a.x, y: a.y, dx: a.dx + b.dx, dy: a.dy + b.dy,
        });
      }
    }
  }
  // Not every blind bay is a blind wall: a handful are closed domestic
  // entrances. Reserve these BEFORE placing diagonals so no timber brace
  // crosses a door. Stable face ordering avoids per-load randomness.
  const blankFaces = faces.filter(({ x, y }) => (x + y) % 2 !== 0);
  // Don't turn an authored wall sconce into a door knocker: these positions
  // are named in the map, never guessed from rendered props.
  const litCells = new Set((Array.isArray(lanterns) ? lanterns : [])
    .map(({ x, y }) => x + ',' + y));
  const doorFaces = blankFaces.filter(({ x, y }, index) =>
    index % 5 === 3 && !litCells.has(x + ',' + y));
  const doorSet = new Set(doorFaces);
  const bracedFaces = blankFaces.filter(face => !doorSet.has(face));
  const wood = material(0x66503a, { roughness: 0.93 });
  const beams = new THREE.InstancedMesh(
    new THREE.BoxGeometry(CELL * 0.92, 0.15, 0.04), wood, faces.length * 2,
  );
  const posts = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.13, wallHeight - 0.48, 0.04), wood,
    faces.length * 2 + cornerJoints.length + bracedFaces.length * 2
      + (upperTrusses ? blankFaces.length * 2 : 0),
  );
  const dummy = new THREE.Object3D();
  faces.forEach(({ x, y, dx, dy, yaw }, faceIndex) => {
    const [wx, wz] = gridToWorld(x, y, center);
    dummy.rotation.y = yaw;
    for (const [band, elevation] of [3.25, wallHeight - 0.21].entries()) {
      dummy.position.set(wx + dx * 1.973, elevation, wz + dy * 1.973);
      dummy.updateMatrix();
      beams.setMatrixAt(faceIndex * 2 + band, dummy.matrix);
    }
    for (const [index, side] of [-1, 1].entries()) {
      const sideways = 1.70 * side;
      dummy.position.set(
        wx + dx * 1.973 + Math.cos(yaw) * sideways,
        wallHeight / 2 - 0.04,
        wz + dy * 1.973 - Math.sin(yaw) * sideways,
      );
      dummy.updateMatrix();
      posts.setMatrixAt(faceIndex * 2 + index, dummy.matrix);
    }
  });
  // Corner joints have a square cross-section and sit on the blocking
  // cell side: their furthest edge remains at 1.995m of the 2m half-cell.
  cornerJoints.forEach(({ x, y, dx, dy }, i) => {
    const [wx, wz] = gridToWorld(x, y, center);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 3.25); // 0.13m square corner timber.
    dummy.position.set(wx + dx * 1.93, wallHeight / 2 - 0.04, wz + dy * 1.93);
    dummy.updateMatrix();
    posts.setMatrixAt(faces.length * 2 + i, dummy.matrix);
  });
  // Mirror a pair of short diagonal braces on each blind frontage. Reuse the
  // existing upright geometry, material and draw call via scaled instances.
  // The 4cm-deep timber stays entirely on the blocked side of the tile.
  bracedFaces.forEach(({ x, y, dx, dy, yaw }, faceIndex) => {
    const [wx, wz] = gridToWorld(x, y, center);
    for (const [sideIndex, side] of [-1, 1].entries()) {
      // Structural A-braces: meet the storey beam at the centre and
      // finish by the lower upright/plinth, never floating mid-wall.
      const sideways = side * 0.85;
      dummy.rotation.set(0, yaw, 0);
      dummy.rotateZ(side * 0.52);
      dummy.scale.set(1, 0.55, 1);
      dummy.position.set(
        wx + dx * 1.973 + Math.cos(yaw) * sideways,
        1.84,
        wz + dy * 1.973 - Math.sin(yaw) * sideways,
      );
      dummy.updateMatrix();
      posts.setMatrixAt(faces.length * 2 + cornerJoints.length + faceIndex * 2 + sideIndex, dummy.matrix);
    }
  });
  // Swordhaven's blind upper storeys need actual timber structure, not
  // another full-height slab of blank limewash. Each bay gets two diagonals
  // running between the existing 3.25m storey beam and upper eave beam.
  // Alternate A/V braces using authored coordinates, not session randomness.
  // Domestic doors lie BELOW this storey, so their upper frontage participates
  // without crossing the closed oak entrances. Reuse the SAME upright mesh.
  if (upperTrusses) {
    const firstUpper = faces.length * 2 + cornerJoints.length + bracedFaces.length * 2;
    const upperY = (3.25 + wallHeight - 0.21) / 2;
    blankFaces.forEach(({ x, y, dx, dy, yaw }, faceIndex) => {
      const [wx, wz] = gridToWorld(x, y, center);
      const pattern = (x * 3 + y) % 4 === 1 ? 1 : -1;
      for (const [sideIndex, side] of [-1, 1].entries()) {
        const sideways = side * 0.85;
        dummy.rotation.set(0, yaw, 0);
        dummy.rotateZ(pattern * side * 0.52);
        dummy.scale.set(1, 0.55, 1);
        dummy.position.set(
          wx + dx * 1.973 + Math.cos(yaw) * sideways,
          upperY,
          wz + dy * 1.973 - Math.sin(yaw) * sideways,
        );
        dummy.updateMatrix();
        posts.setMatrixAt(firstUpper + faceIndex * 2 + sideIndex, dummy.matrix);
      }
    });
  }
  beams.instanceMatrix.needsUpdate = true;
  posts.instanceMatrix.needsUpdate = true;
  beams.name = 'chronicles-town-timber-storey-beams';
  posts.name = 'chronicles-town-timber-uprights';
  beams.castShadow = false;
  posts.castShadow = false;
  town.add(beams, posts);
  addSettlementResidentialDoors(town, { doorFaces, center });
}

// Closed oak doors make intermittent blank bays read as inhabited homes,
// without introducing false interaction targets or touching the authored grid.
// All doors share THREE instanced batches rather than one mesh per house.
function addSettlementResidentialDoors(town, { doorFaces, center }) {
  if (!doorFaces.length) return;
  const doorHeight = 1.46;
  // A single merged door leaf provides four raised, tongue-and-groove oak
  // boards. Shallow seams catch street lighting without another material,
  // texture, mesh, batch, or per-frame work. All relief ends before z=2m.
  const leafParts = [new THREE.BoxGeometry(1.16, 2.22, 0.014)];
  for (const x of [-0.432, -0.144, 0.144, 0.432]) {
    const plank = new THREE.BoxGeometry(0.258, 2.12, 0.006);
    plank.translate(x, 0, 0.010);
    leafParts.push(plank);
  }
  const leafGeometry = mergeGeometries(leafParts, false);
  leafParts.forEach(part => part.dispose());
  if (!leafGeometry) throw new Error('Swordhaven oak door leaf could not be merged');
  const panel = new THREE.InstancedMesh(
    leafGeometry, material(0x453122, { roughness: 0.96 }), doorFaces.length);
  panel.name = 'chronicles-town-residential-door-panels';
  const frameParts = [];
  for (const side of [-1, 1]) {
    const jamb = new THREE.BoxGeometry(0.15, 2.38, 0.016);
    jamb.translate(side * 0.66, 0, 0);
    frameParts.push(jamb);
  }
  const lintel = new THREE.BoxGeometry(1.47, 0.15, 0.018);
  lintel.translate(0, 1.24, 0);
  frameParts.push(lintel);
  const threshold = new THREE.BoxGeometry(1.47, 0.10, 0.018);
  threshold.translate(0, -1.19, 0);
  frameParts.push(threshold);
  // A shallow pitched oak pediment gives each residence an unmistakable
  // street-facing entrance. Two rafters and a keystone are merged into the
  // existing door-frame draw call, below the 3.25m storey beam and wholly
  // inside the blocked cell (frame origin at z=1.988m).
  for (const side of [-1, 1]) {
    const rafter = new THREE.BoxGeometry(0.74, 0.095, 0.016);
    rafter.rotateZ(-side * 0.26);
    rafter.translate(side * 0.35, 1.48, 0.002);
    frameParts.push(rafter);
  }
  const keystone = new THREE.BoxGeometry(0.16, 0.18, 0.016);
  keystone.translate(0, 1.58, 0);
  frameParts.push(keystone);
  const frameGeometry = mergeGeometries(frameParts, false);
  frameParts.forEach(part => part.dispose());
  if (!frameGeometry) throw new Error('Swordhaven residential door frame could not be merged');
  const frames = new THREE.InstancedMesh(
    frameGeometry, material(0x896747, { roughness: 0.94 }), doorFaces.length);
  frames.name = 'chronicles-town-residential-door-frames';
  // The original ring and two modest horizontal metal straps share the
  // original knocker batch. Strap geometry is offset because the instance is
  // anchored at the ring (+0.34m from door centre), not the door centre.
  const ironParts = [new THREE.RingGeometry(0.066, 0.093, 12)];
  for (const y of [-0.70, 0.70]) {
    const strap = new THREE.BoxGeometry(0.98, 0.075, 0.006);
    strap.translate(-0.34, y, -0.004);
    ironParts.push(strap);
  }
  const ironGeometry = mergeGeometries(ironParts, false);
  ironParts.forEach(part => part.dispose());
  if (!ironGeometry) throw new Error('Swordhaven door ironwork could not be merged');
  const knockers = new THREE.InstancedMesh(
    ironGeometry, material(0xb9a17c, {
      metalness: 0.48, roughness: 0.58, side: THREE.DoubleSide,
    }), doorFaces.length);
  knockers.name = 'chronicles-town-residential-door-knockers';
  const dummy = new THREE.Object3D();
  doorFaces.forEach(({ x, y, dx, dy, yaw }, index) => {
    const [wx, wz] = gridToWorld(x, y, center);
    dummy.rotation.set(0, yaw, 0);
    dummy.position.set(wx + dx * 1.983, doorHeight, wz + dy * 1.983);
    dummy.updateMatrix();
    panel.setMatrixAt(index, dummy.matrix);
    dummy.position.set(wx + dx * 1.988, doorHeight, wz + dy * 1.988);
    dummy.updateMatrix();
    frames.setMatrixAt(index, dummy.matrix);
    // The ring lies just beyond the oak front but still within the 2m
    // blocked half-cell. It cannot create an invisible street obstruction.
    dummy.position.set(wx + dx * 1.998 + Math.cos(yaw) * 0.34,
      doorHeight, wz + dy * 1.998 - Math.sin(yaw) * 0.34);
    dummy.updateMatrix();
    knockers.setMatrixAt(index, dummy.matrix);
  });
  for (const batch of [panel, frames, knockers]) {
    batch.instanceMatrix.needsUpdate = true;
    batch.castShadow = false;
    batch.receiveShadow = true;
    batch.userData.chroniclesDecorativeOnly = true;
    town.add(batch);
  }
}

// Sparse district landmarks on EXISTING wall cells. Shallow fixtures sit
// wholly inside blocked 4m cells and cannot alter the walkable grid. Three
// instanced meshes cover all sconces; emissive amber glass adds no point lights.
function addSettlementWallLanterns(town, { grid, blocked, center, placements }) {
  if (!Array.isArray(placements) || !placements.length) return;
  const directions = {
    north: { dx: 0, dy: -1, yaw: Math.PI },
    east: { dx: 1, dy: 0, yaw: Math.PI / 2 },
    south: { dx: 0, dy: 1, yaw: 0 },
    west: { dx: -1, dy: 0, yaw: -Math.PI / 2 },
  };
  const blockedCells = new Set(blocked.map(({ x, y }) => x + ',' + y));
  const seen = new Set();
  const valid = [];
  for (const placement of placements.slice(0, 12)) {
    const { x, y, side } = placement || {};
    const facing = directions[side];
    const id = x + ',' + y + ',' + side;
    if (!Number.isInteger(x) || !Number.isInteger(y) || !facing
      || !blockedCells.has(x + ',' + y) || seen.has(id)
      || grid[y + facing.dy]?.[x + facing.dx] !== '.') continue;
    seen.add(id);
    valid.push({ x, y, ...facing });
  }
  if (!valid.length) return;
  const iron = material(0x514032, { metalness: 0.43, roughness: 0.53 });
  const amber = material(0xf2b967, {
    emissive: 0x98521b, emissiveIntensity: 0.7, roughness: 0.36,
  });
  // Keep the same THREE instanced batches and placement transforms, but
  // replace flat orange rectangles with readable wrought-iron casements:
  // side stiles, upper/lower rails, a fine mullion and a small lower finial.
  // Every vertex stays within the existing '#' cell (outward <2.0m).
  const cageParts = [];
  const plate = new THREE.BoxGeometry(0.13, 0.78, 0.014);
  plate.translate(0, 0.12, -0.026);
  cageParts.push(plate);
  for (const side of [-1, 1]) {
    const stile = new THREE.BoxGeometry(0.050, 0.53, 0.012);
    stile.translate(side * 0.22, 0.20, 0.013);
    cageParts.push(stile);
  }
  for (const y of [-0.075, 0.47]) {
    const crossRail = new THREE.BoxGeometry(0.49, 0.053, 0.012);
    crossRail.translate(0, y, 0.013);
    cageParts.push(crossRail);
  }
  const mullion = new THREE.BoxGeometry(0.035, 0.47, 0.012);
  mullion.translate(0, 0.20, 0.013);
  cageParts.push(mullion);
  const midRail = new THREE.BoxGeometry(0.45, 0.033, 0.012);
  midRail.translate(0, 0.19, 0.013);
  cageParts.push(midRail);
  const finial = new THREE.BoxGeometry(0.075, 0.075, 0.017);
  finial.rotateZ(Math.PI / 4);
  finial.translate(0, -0.18, 0);
  cageParts.push(finial);
  const cageGeometry = mergeGeometries(cageParts, false);
  cageParts.forEach(part => part.dispose());
  if (!cageGeometry) throw new Error('Swordhaven lantern cage geometry could not be merged');
  const mounts = new THREE.InstancedMesh(cageGeometry, iron, valid.length);

  // Old amber emission is unchanged: no new point light or shadow budget.
  const glass = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.38, 0.46, 0.035), amber, valid.length,
  );
  // The peaked, two-rafter oak/iron hood is a single silhouette drawn through
  // the original cap InstancedMesh, not a separate object for each sconce.
  const capParts = [new THREE.BoxGeometry(0.59, 0.10, 0.035)];
  for (const side of [-1, 1]) {
    const rafter = new THREE.BoxGeometry(0.37, 0.075, 0.034);
    rafter.rotateZ(-side * 0.45);
    rafter.translate(side * 0.155, 0.13, 0);
    capParts.push(rafter);
  }
  const capGeometry = mergeGeometries(capParts, false);
  capParts.forEach(part => part.dispose());
  if (!capGeometry) throw new Error('Swordhaven lantern cap geometry could not be merged');
  const caps = new THREE.InstancedMesh(capGeometry, iron, valid.length);
  const dummy = new THREE.Object3D();
  valid.forEach(({ x, y, dx, dy, yaw }, i) => {
    const [wx, wz] = gridToWorld(x, y, center);
    dummy.rotation.y = yaw;
    for (const [mesh, outward, height] of [
      [mounts, 1.974, 1.68],
      [glass, 1.974, 1.88],
      [caps, 1.974, 2.14],
    ]) {
      dummy.position.set(wx + dx * outward, height, wz + dy * outward);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
  });
  for (const [mesh, name] of [
    [mounts, 'chronicles-town-wall-lantern-mounts'],
    [glass, 'chronicles-town-wall-lantern-glass'],
    [caps, 'chronicles-town-wall-lantern-caps'],
  ]) {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false; // The three fixtures are distant instances.
    mesh.userData.chroniclesDecorativeOnly = true;
    town.add(mesh);
  }
}

// Pitched roof silhouettes on authored 2–6-cell solid wall runs. The six
// triangles are shared by ONE instanced mesh regardless of span width. High
// eaves may overhang the road visually but never alter collision geometry. Saved party cells never change.
function addSettlementRoofRuns(town, { grid, blocked, center, runs, wallHeight = 1.6, trimTimber = null, trimStucco = null }) {
  if (!Array.isArray(runs) || !runs.length) return;
  const solid = new Set(blocked.map(({ x, y }) => x + ',' + y));
  const claimedCells = new Set();
  const valid = [];
  for (const run of runs.slice(0, 12)) {
    const { x, y, width } = run || {};
    if (!Number.isInteger(x) || !Number.isInteger(y)
      || !Number.isInteger(width) || width < 2 || width > 6) continue;
    const cells = Array.from({ length: width }, (_, dx) => (x + dx) + ',' + y);
    if (cells.some(key => !solid.has(key) || claimedCells.has(key))
      || !cells.some((_, dx) =>
        grid[y - 1]?.[x + dx] === '.' || grid[y + 1]?.[x + dx] === '.')) continue;
    cells.forEach(key => claimedCells.add(key));
    valid.push(run);
  }
  if (!valid.length) return;
  // Small 22cm eaves reveal the pitched roof from street level. Their
  // underside is >6m above the walkable grid; collisions stay unchanged.
  // No extra triangles, instances or draw calls on mobile.
  const eave = 0.22;
  const length = CELL * 4 + eave * 2;
  const depth = CELL + eave * 2;
  const vertices = new Float32Array([
    -length / 2, 0, -depth / 2,
    length / 2, 0, -depth / 2,
    -length / 2, 0, depth / 2,
    length / 2, 0, depth / 2,
    -length / 2, 0.92, 0,
    length / 2, 0.92, 0,
  ]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  // UVs follow the roof slope instead of projecting a flat roof-colour
  // triangle. Preserve all six vertices and 18 indices for old mobile budgets.
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([
    0, 0, 1, 0, 0, 1, 1, 1, 0, 0.5, 1, 0.5,
  ], 2));
  geometry.setIndex([0, 1, 5, 0, 5, 4, 4, 5, 3, 4, 3, 2, 0, 4, 2, 1, 3, 5]);
  geometry.computeVertexNormals();
  const roofs = new THREE.InstancedMesh(
    geometry, material(0xb88d75, {
      map: swordhavenSurfaceTexture('roof'),
      normalMap: swordhavenSurfaceNormalTexture('roof'),
      normalScale: new THREE.Vector2(0.35, 0.35),
      side: THREE.DoubleSide, roughness: 0.95,
    }), valid.length,
  );
  const dummy = new THREE.Object3D();
  // Three restrained clay shades break up identical roof runs without
  // extra meshes, materials, or random flicker between visits.
  const roofTints = [
    new THREE.Color('#ffffff'),
    new THREE.Color('#eee1d5'),
    new THREE.Color('#e0d4cb'),
  ];
  valid.forEach(({ x, y, width }, index) => {
    const [wx, wz] = gridToWorld(x + (width - 1) / 2, y, center);
    // The shared six-vertex roof shell supports per-run roof pitch through
    // its instance Y scale; the roof cap, eaves and authored collision grid
    // stay unchanged. Non-Swordhaven settlements retain the original rise.
    const rise = trimTimber ? swordhavenRoofRise({ x, y, width }) : 0.92;
    dummy.scale.set((CELL * width + eave * 2) / length, rise / 0.92, 1);
    dummy.position.set(wx, wallHeight - 0.04, wz);
    dummy.updateMatrix();
    roofs.setMatrixAt(index, dummy.matrix);
    roofs.setColorAt(index, roofTints[(x * 5 + y * 7 + width) % roofTints.length]);
  });
  roofs.instanceMatrix.needsUpdate = true;
  roofs.instanceColor.needsUpdate = true;
  roofs.name = 'chronicles-town-south-pitched-roofs';
  roofs.castShadow = false;
  roofs.receiveShadow = true;
  town.add(roofs);
  // The 7 authored Swordhaven terrace roofs gain one coherent oak edge
  // treatment; other settlements retain their old roofing silhouette.
  if (trimTimber) {
    dressSwordhavenRoofRuns(town, {
      runs: valid, center, wallHeight, eave, timber: trimTimber,
    });
    // Decorative roof windows face only existing traversable streets.
    // They share the same verified runs; the collision/route grid is intact.
    dressSwordhavenDormers(town, {
      runs: valid, grid, center, wallHeight, eave,
      timber: trimTimber, plaster: trimStucco, roofMaterial: roofs.material,
    });
    // Only some of these already-authorized house roofs have flues; keep the
    // draw-call budget fixed at two batches for all residential chimneys.
    dressSwordhavenRoofChimneys(town, { runs: valid, center, wallHeight, eave });
  }
}

// C3's two wheel-worn lanes follow the actual world axes, including
// the four approaches to the junction. No additional texture or mesh.
// The profile is symmetric and fades into the centre of the junction.
export function chroniclesBannerCartWear(x, z) {
  const ax = Math.abs(x), az = Math.abs(z);
  const smooth = (v, a, b) => THREE.MathUtils.smoothstep(v, a, b);
  const rut = q => 1 - smooth(Math.abs(q - 0.66), 0.066, 0.3696);
  const ns = rut(ax) * (1 - smooth(ax, 1.10, 1.32)) * smooth(az, 0.85, 2);
  const ew = rut(az) * (1 - smooth(az, 1.10, 1.32)) * smooth(ax, 0.85, 2);
  // Packed wheel tracks alternate between weathered and freshly worn
  // stretches. Use absolute along-axis distance for continuous symmetric
  // wear on all approaches; the junction and road edges remain unchanged.
  const strength = along => 0.825 + 0.175 * Math.cos(along * 0.58);
  // A little more contrast keeps the compacted wheel lanes visible at walking eye level.
  return 1 - 0.32 * Math.max(ns * strength(az), ew * strength(ax));
}

// Local erosion in the undeformed road coordinate system. The same
// pigments follow the existing bend/width shader without visible seams.
export function chroniclesBannerRoadErosion(x, z) {
  const smooth = (v, a, b) => THREE.MathUtils.smoothstep(v, a, b);
  const vertical = Math.abs(z) > Math.abs(x);
  const along = vertical ? z : x;
  const across = vertical ? x : z;
  const fade = smooth(Math.abs(along), 2, 5);
  const patch = 0.5 + 0.3 * Math.sin(along * 0.67 + across * 2.1)
    + 0.2 * Math.cos(along * 1.41 - across * 3.4);
  const edge = smooth(Math.abs(across), 0.83, 1.29);
  const rut = 1 - smooth(Math.abs(Math.abs(across) - 0.66), 0.06, 0.30);
  const dry = fade * edge * patch;
  const compact = fade * rut * (1 - patch);
  // Thin, broken olive patina between the wheel lanes, never at the junction.
  // Reuse the continuous erosion field instead of stamping a repeated stripe.
  const centerPatina = fade * (1 - smooth(Math.abs(across), 0.09, 0.28))
    * smooth(patch, 0.45, 0.85);
  return [1 + 0.12 * dry - 0.07 * compact - 0.06 * centerPatina,
    1 + 0.075 * dry - 0.085 * compact + 0.045 * centerPatina,
    1 + 0.035 * dry - 0.09 * compact - 0.08 * centerPatina];
}

// Soft ambient canopy occlusion across the actual north gateway in C3.
// The darker passage opens into a bright clearing beyond it. This is a
// static contact-light approximation, not a projected moving sun shadow.
export function chroniclesBannerGatewayShade(x, z) {
  const smooth = THREE.MathUtils.smoothstep;
  const canopy = 1 - smooth(Math.abs(z + 12), 1.2, 6.2);
  const corridor = 1 - smooth(Math.abs(x), 1.15, 4.4);
  const dapple = 0.79 + 0.13 * Math.sin(x * 2.5 + z * 1.1)
    + 0.08 * Math.cos(x * 4.1 - z * 0.85);
  return canopy * corridor * dapple;
}

// Two broad sun-dried meadow communities in canonical C3. These are
// pigments baked into the existing terrain vertices, not gameplay zones.
// Fade out at woodland roots, so the shaded forest-floor ramp survives.
export function chroniclesBannerMeadowDryness(x, y, rootDistance) {
  const southwest = Math.exp(-((x - 5.2) ** 2 / 11 + (y - 10.2) ** 2 / 4.8));
  const northeast = Math.exp(-((x - 15.4) ** 2 / 10 + (y - 2.1) ** 2 / 3.2));
  return Math.max(southwest, northeast)
    * THREE.MathUtils.smoothstep(rootDistance, 1, 2.8);
}

// Cool, fresher meadow communities between the dry clearings and shaded
// roots. This is static habitat pigmentation, not simulated rainfall or
// a new gameplay zone. Keep dry and cool pigments mutually attenuated.
export function chroniclesBannerMeadowFreshness(x, y, rootDistance) {
  const northwest = Math.exp(-((x - 4.5) ** 2 / 15 + (y - 2.8) ** 2 / 5));
  const southeast = Math.exp(-((x - 15.7) ** 2 / 14 + (y - 11.4) ** 2 / 6));
  return Math.max(northwest, southeast)
    * THREE.MathUtils.smoothstep(rootDistance, 0.8, 2.2)
    * (1 - chroniclesBannerMeadowDryness(x, y, rootDistance));
}

// The terrain and meadow instances share the same authored root-distance
// field. Search the bounded neighborhood; farther roots are neutral.
export function chroniclesBannerMeadowRootDistance(grid, x, y) {
  let distance = 2.8;
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const gx = Math.round(x) + dx, gy = Math.round(y) + dy;
      if (grid[gy]?.[gx] === '#') distance = Math.min(distance, Math.hypot(gx - x, gy - y));
    }
  }
  return distance;
}

// Diffuse meadow light lifts the outer root-shadow penumbra while
// preserving contact darkness and completely neutral open clearings.
export function chroniclesBannerMeadowRootShade(distance) {
  const smooth = THREE.MathUtils.smoothstep;
  const contact = 1 - smooth(distance, 0.6, 2.8);
  return 0.25 * contact * (1 - 0.18 * smooth(distance, 0.6, 1.6));
}

// Extra occlusion in overlapping woodland margins, not under isolated
// roots or in open clearings. Baked once into existing terrain vertices.
export function chroniclesBannerWoodlandDensityShade(grid, x, y, distance) {
  const smooth = THREE.MathUtils.smoothstep;
  const fringe = smooth(distance, 0.6, 1.2) * (1 - smooth(distance, 1.2, 2.8));
  if (!fringe) return 0;
  let cover = 0;
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const gx = Math.round(x) + dx, gy = Math.round(y) + dy;
      if (grid[gy]?.[gx] !== '#') continue;
      cover += 1 - smooth(Math.hypot(gx - x, gy - y), 0.6, 2.8);
    }
  }
  return 0.055 * fringe * smooth(cover, 1, 4);
}

// Raise only the non-playable outer scenery ring. A two-cell flat
// buffer keeps interpolation between terrain vertices away from traversal.
export function chroniclesBannerHorizonRise(x, y, width, height) {
  const outside = Math.max(0, -x, x - width + 1, -y, y - height + 1);
  const ramp = THREE.MathUtils.smoothstep(outside, 1.5, 3.5);
  const ridge = 1.15 + 0.65 * Math.sin(x * 0.37 + y * 0.28)
    * Math.cos(y * 0.31 - x * 0.18);
  // Broad asymmetrical woodland shoulders flank the northbound approach.
  // Keep the central Swordhaven sightline and all playable ground flat;
  // only the existing outer-ring vertices receive the additional relief.
  if (width !== 21 || height !== 15) return ramp * ridge;
  const north = THREE.MathUtils.smoothstep(-y, 1.5, 3.5);
  const west = THREE.MathUtils.smoothstep(-x, 1.5, 3.5);
  const east = THREE.MathUtils.smoothstep(x - width + 1, 1.5, 3.5);
  const northwest = 2.15 * Math.exp(-(((x - 3.4) / 3.8) ** 2));
  const northeast = 1.65 * Math.exp(-(((x - 16.8) / 3.1) ** 2));
  const westShoulder = 1.05 * Math.exp(-(((y - 4.0) / 4.2) ** 2));
  const eastShoulder = 0.85 * Math.exp(-(((y - 9.8) / 3.8) ** 2));
  return ramp * ridge + Math.max(north * (northwest + northeast),
    west * westShoulder, east * eastShoulder);
}

// An atmospheric distant ridge, not an extension of the collision grid.
 // It follows the camera-relative dome and is painted before world geometry.
export function createBannerRoadDistantRidge(coarsePointer = false) {
  const segments = coarsePointer ? 48 : 72;
  const positions = [], colors = [], indices = [];
  for (let i = 0; i <= segments; i++) {
    const a = i === segments ? 0 : i * Math.PI * 2 / segments;
    const h = 5.7 + 2.1 * Math.sin(3 * a + 0.8)
      + 1.3 * Math.cos(5 * a - 0.4) + 0.65 * Math.sin(9 * a + 1.1);
    const x = 55 * Math.cos(a), z = 55 * Math.sin(a);
    // Atmospheric silhouette: a narrow soft crest over the distant
    // ridge body. Keep the same radius and peak heights, but let sky
    // colour show through gradually instead of cutting a hard grey edge.
    positions.push(x, -7, z, x, h - 0.85, z, x, h, z);
    // Broad, continuous mineral/woodland pigment changes suggest slopes
    // receding into haze rather than a uniformly painted silhouette.
    // Fade their contrast toward the soft crest and retain the same alpha.
    const facet = 0.5 + 0.32 * Math.cos(3 * a + 1.4)
      + 0.18 * Math.sin(5 * a + 0.7);
    const shadow = 1 - facet;
    const crestR = 0.97 - 0.035 * shadow;
    const crestG = 0.99 - 0.025 * shadow;
    const crestB = 1 - 0.012 * shadow;
    colors.push(0.83 - 0.10 * shadow, 0.88 - 0.075 * shadow, 0.86 - 0.045 * shadow, 0.92,
      crestR, crestG, crestB, 0.68, crestR, crestG, crestB, 0);
    if (i) {
      const j = 3 * (i - 1);
      indices.push(j, j + 1, j + 3, j + 3, j + 1, j + 4,
        j + 1, j + 2, j + 4, j + 4, j + 2, j + 5);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  const ridge = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    color: 0x9eb8b6, vertexColors: true, side: THREE.DoubleSide,
    transparent: true, forceSinglePass: true, fog: false, toneMapped: false, depthWrite: false,
  }));
  ridge.name = 'chronicles-banner-distant-ridge';
  // Composite over the distant cloud panorama, never over foreground
  // depth-writing scenery; the sky itself remains camera-relative.
  ridge.renderOrder = -96;
  ridge.frustumCulled = false;
  return ridge;
}

// A distant mountain massif belongs to the atmosphere rather than the
// collision grid. One camera-relative ribbon, with broad summits, shorter
// spurs and a soft crest, sits behind all real depth-writing scenery.
export function createTerraHighlandMassif(coarsePointer = false) {
  const segments = coarsePointer ? 64 : 96;
  const positions = [], colors = [], indices = [];
  // Back-to-front index order composites both mountain ranges in one draw.
  // The near range has a different rhythm and more mineral contrast.
  for (const near of [false, true]) {
    const offset = positions.length / 3;
    const radius = near ? 52 : 55;
    for (let i = 0; i <= segments; i++) {
      const a = i === segments ? 0 : i * Math.PI * 2 / segments;
      const shoulder = 0.5 + 0.5 * Math.cos(3 * a + 0.7);
      const spur = Math.abs(Math.sin(7 * a - 0.8));
      const distantHeight = 7.0 + 10.0 * shoulder ** 1.4 + 3.6 * spur
        + 1.1 * Math.sin(13 * a + 0.4);
      const h = near ? distantHeight * 0.43 + 1.1
        + 1.6 * (0.5 + 0.5 * Math.sin(5 * a + 1.8))
        + 0.85 * Math.abs(Math.sin(11 * a - 0.2)) : distantHeight;
      const x = radius * Math.cos(a), z = radius * Math.sin(a);
      positions.push(x, -7, z, x, h - 0.75, z, x, h, z);
      if (near) {
        const face = 0.82 + 0.09 * Math.cos(5 * a + 0.3)
          + 0.06 * Math.sin(11 * a + 0.9);
        colors.push(0.59, 0.66, 0.72, 0.96,
          face * 0.89, face * 0.95, face, 0.94,
          face * 0.89, face * 0.95, face, 0);
      } else {
        colors.push(0.76, 0.82, 0.87, 0.90,
          0.96, 0.98, 1, 0.82, 0.96, 0.98, 1, 0);
      }
      if (i) {
        const j = offset + 3 * (i - 1);
        indices.push(j, j + 1, j + 3, j + 3, j + 1, j + 4,
          j + 1, j + 2, j + 4, j + 4, j + 2, j + 5);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  const massif = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    color: 0x879dac, vertexColors: true, side: THREE.DoubleSide,
    transparent: true, forceSinglePass: true, fog: false, toneMapped: false, depthWrite: false,
  }));
  massif.name = 'chronicles-terra-highland-massif';
  massif.renderOrder = -96;
  massif.frustumCulled = false;
  return massif;
}

// Small ambient-contact accents for authored trees on shadowless touch
// devices. These are neither projected solar shadows nor new obstacles.
export function createBannerRoadRootContacts(scenery, grid, center) {
  const trunks = scenery.getObjectByName('chronicles-terra-broadleafTrunk');
  if (!trunks?.isInstancedMesh) return null;
  const source = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  const roots = [];
  for (let i = 0; i < trunks.count; i++) {
    trunks.getMatrixAt(i, source);
    const e = source.elements;
    const gx = Math.round(e[12] / CELL) + center.x;
    const gy = Math.round(e[14] / CELL) + center.y;
    if (grid[gy]?.[gx] !== '#') continue;
    scale.setFromMatrixScale(source);
    const ox = e[12] - (gx - center.x) * CELL;
    const oz = e[14] - (gy - center.y) * CELL;
    const radius = Math.min(1.05, 0.72 * scale.x + 0.16,
      CELL / 2 - Math.max(Math.abs(ox), Math.abs(oz)) - 0.06);
    if (radius < 0.15) continue;
    roots.push([e[12], e[14], radius]);
  }
  if (!roots.length) return null;
  // A center, an inner ring and a transparent edge soften the penumbra.
  // Vertex alpha is interpolated by Three's standard vertex-color path.
  const segments = 12;
  const positions = [0, 0, 0], colors = [0.16, 0.20, 0.12, 0.31], indices = [];
  for (const [radius, opacity] of [[0.48, 0.18], [1, 0]]) {
    for (let i = 0; i < segments; i++) {
      const a = i * Math.PI * 2 / segments;
      positions.push(radius * Math.cos(a), 0, radius * Math.sin(a));
      colors.push(0.16, 0.20, 0.12, opacity);
    }
  }
  for (let i = 0; i < segments; i++) {
    const a = 1 + i, b = 1 + (i + 1) % segments;
    indices.push(0, b, a, a, b, a + segments, a + segments, b, b + segments);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  const contacts = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({
    color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }), roots.length);
  contacts.name = 'chronicles-banner-root-contacts';
  // The authored blocked cells retain the same flat terrain height as paths.
  const matrix = new THREE.Matrix4();
  roots.forEach(([x, z, radius], i) => {
    matrix.makeScale(radius, 1, radius);
    matrix.setPosition(x, -0.060, z);
    contacts.setMatrixAt(i, matrix);
  });
  contacts.instanceMatrix.needsUpdate = true;
  return contacts;
}

// Native coast/marsh/ash tracks lose their perfectly cut rectangular
// edges. The existing opaque road batch reveals the real ground through
// a static world-space erosion mask, continuous across tile boundaries.
// Intersections and non-axis authored cells retain their full footprint.
function applyWildTrackErosion(material) {
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>', `#include <common>
      varying vec2 vWildTrackWorld;
      varying vec2 vWildTrackEdge;`,
    ).replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 trackWorld = vec4(position, 1.0);
      vWildTrackEdge = vec2(0.0);
      #ifdef USE_INSTANCING
        trackWorld = instanceMatrix * trackWorld;
        if (instanceMatrix[0][0] < 0.9) {
          vWildTrackEdge = vec2(position.x * 0.5, abs(trackWorld.z));
        } else if (instanceMatrix[2][2] < 0.9) {
          vWildTrackEdge = vec2(position.z * 0.5, abs(trackWorld.x));
        }
      #endif
      vWildTrackWorld = trackWorld.xz;`);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>', `#include <common>
      varying vec2 vWildTrackWorld;
      varying vec2 vWildTrackEdge;
      float wildTrackCoverage(vec2 p, vec2 edge) {
        float approach = smoothstep(2.0, 5.5, edge.y);
        float ripple = 0.065 * sin(p.x * 2.3 + p.y * 1.7)
          + 0.035 * cos(p.y * 4.1 - p.x * 2.8);
        float erosion = smoothstep(0.76, 0.99, abs(edge.x) + ripple);
        return 1.0 - approach * erosion;
      }`,
    ).replace('#include <color_fragment>', `#include <color_fragment>
      vec2 gritCell = floor(vWildTrackWorld * 18.0);
      float grit = fract(sin(dot(gritCell, vec2(127.1, 311.7))) * 43758.5453);
      if (grit > wildTrackCoverage(vWildTrackWorld, vWildTrackEdge)) discard;`);
  };
  material.customProgramCacheKey = () => 'chronicles-terra-wild-track-erosion-v1';
}

function applyBannerCartWear(material) {
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>', '#include <common>\nvarying vec2 vChroniclesRoadPosition;',
    ).replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 chroniclesRoadPosition = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        chroniclesRoadPosition = instanceMatrix * chroniclesRoadPosition;
      #endif
      vChroniclesRoadPosition = chroniclesRoadPosition.xz;`);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>', `#include <common>
      varying vec2 vChroniclesRoadPosition;
      float chroniclesCartWear(vec2 p) {
        vec2 a = abs(p);
        vec2 rut = 1.0 - smoothstep(vec2(0.066), vec2(0.3696), abs(a - vec2(0.66)));
        vec2 axis = 1.0 - smoothstep(vec2(1.10), vec2(1.32), a);
        vec2 fade = smoothstep(vec2(0.85), vec2(2.0), a.yx);
        vec2 wear = rut * axis * fade;
        vec2 wearStrength = vec2(0.825) + 0.175 * cos(a.yx * 0.58);
        wear *= wearStrength;
        return 1.0 - 0.32 * max(wear.x, wear.y);
      }
      float chroniclesGatewayShade(vec2 p) {
        float canopy = 1.0 - smoothstep(1.2, 6.2, abs(p.y + 12.0));
        float corridor = 1.0 - smoothstep(1.15, 4.4, abs(p.x));
        float dapple = 0.79 + 0.13 * sin(p.x * 2.5 + p.y * 1.1)
          + 0.08 * cos(p.x * 4.1 - p.y * 0.85);
        return canopy * corridor * dapple;
      }
      vec3 chroniclesRoadErosion(vec2 p) {
        bool vertical = abs(p.y) > abs(p.x);
        float along = vertical ? p.y : p.x;
        float across = vertical ? p.x : p.y;
        float fade = smoothstep(2.0, 5.0, abs(along));
        // 'patch' is a reserved GLSL keyword, even on WebGL2.
        float erosionPatch = 0.5 + 0.3 * sin(along * 0.67 + across * 2.1)
          + 0.2 * cos(along * 1.41 - across * 3.4);
        float edge = smoothstep(0.83, 1.29, abs(across));
        float rut = 1.0 - smoothstep(0.06, 0.30, abs(abs(across) - 0.66));
        float dry = fade * edge * erosionPatch;
        float compact = fade * rut * (1.0 - erosionPatch);
        float centerPatina = fade * (1.0 - smoothstep(0.09, 0.28, abs(across)))
          * smoothstep(0.45, 0.85, erosionPatch);
        return vec3(1.0) + vec3(0.12, 0.075, 0.035) * dry
          - vec3(0.07, 0.085, 0.09) * compact
          + vec3(-0.06, 0.045, -0.08) * centerPatina;
      }`,
    ).replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb *= chroniclesCartWear(vChroniclesRoadPosition);
      diffuseColor.rgb *= chroniclesRoadErosion(vChroniclesRoadPosition);
      diffuseColor.rgb *= vec3(1.0) - vec3(0.29, 0.23, 0.16)
        * chroniclesGatewayShade(vChroniclesRoadPosition);`);
  };
  material.customProgramCacheKey = () => 'chronicles-c3-cart-wear-erosion-v132';
}

// Low atmospheric pockets among the distant northern tree roots. Both
// ribbons live outside the collision grid, with soft ends and vertical
// fades. A single transparent batch, not volumetric fog or a new light.
export function createBannerWoodlandMist(center, coarsePointer = false) {
  const segments = coarsePointer ? 12 : 20;
  const positions = [], colors = [], indices = [];
  // Paint far-to-near so the two faint pockets composite in one draw.
  for (const ring of [2.65, 1.55]) {
    const offset = positions.length / 3;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const gx = 1 + 18 * t;
      const x = (gx - center.x) * CELL;
      const z = (-ring - center.y) * CELL + 0.65 * Math.sin(t * Math.PI * 4 + ring);
      const base = chroniclesBannerHorizonRise(gx, z / CELL + center.y, 21, 15);
      const edge = Math.sin(Math.PI * t) ** 1.4;
      const pocket = 0.55 + 0.45 * Math.cos(t * Math.PI * 5 + ring) ** 2;
      const alpha = edge * pocket * (ring > 2 ? 0.25 : 0.20);
      const top = 2.5 + 0.60 * Math.sin(t * Math.PI * 3 + ring);
      // Dense pockets rise a little higher than the thin connecting mist.
      // Keep the bottom feather and the original upper silhouette intact.
      const crest = 0.56 + 0.54 * pocket + 0.10 * Math.sin(t * Math.PI * 4 + ring);
      positions.push(x, base + 0.02, z, x, base + crest, z, x, base + top, z);
      colors.push(1, 1, 1, 0, 1, 1, 1, alpha, 1, 1, 1, 0);
      if (i) {
        const j = offset + (i - 1) * 3;
        indices.push(j, j + 3, j + 1, j + 3, j + 4, j + 1,
          j + 1, j + 4, j + 2, j + 4, j + 5, j + 2);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const mist = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    color: 0xb8c6bb, vertexColors: true, transparent: true,
    opacity: 0.70, depthWrite: false, side: THREE.DoubleSide,
    forceSinglePass: true, fog: true, toneMapped: false,
  }));
  mist.name = 'chronicles-banner-woodland-mist';
  return mist;
}

export function buildChroniclesCampaignExterior(scene, { scenePlan = {}, coarsePointer = false } = {}) {
  const grid = scenePlan.grid || [];
  const width = Math.max(1, Number(scenePlan.width) || grid[0]?.length || 19);
  const height = Math.max(1, Number(scenePlan.height) || grid.length || 15);
  const sceneCenter = scenePlan.center || { x: Math.floor(width / 2), y: Math.floor(height / 2) };
  const roadMap = scenePlan.mapId === 'banner-road';
  const rookwoodGround = scenePlan.mapId === 'rookwood-first-book';
  const forest = rookwoodGround || scenePlan.biome === 'forest';
  // Terra biomes tint ground, rock and sky; collision is always the grid.
  const biome = TERRA_BIOMES[scenePlan.biome] || null;
  // Authored towns (First Book Swordhaven) dress their interior blocks as the
  // same half-timbered houses as the legacy square; collision stays the grid.
  const settlement = scenePlan.regionKind === 'settlement';
  const authoredWallHeight = scenePlan.landscape?.streetWallHeight;
  const streetWallHeight = settlement && Number.isFinite(authoredWallHeight)
    && authoredWallHeight >= 3.2 && authoredWallHeight <= 9.6 ? authoredWallHeight : 1.6;
  const village = settlement ? createSwordhavenMaterials() : null;
  // The walkable transition tile borders a solid perimeter cell. Carve its
  // VISIBLE mesh only, otherwise the user walks into a decorative brick wall.
  const townPassages = settlement && streetWallHeight >= 4.4
    ? (scenePlan.content || [])
      .filter((entry) => entry.kind === 'exit' && entry.visible !== false)
      .map((entry) => ({ id: entry.id, passage: chroniclesTownWallPassage(entry, grid) }))
      .filter((entry) => entry.passage)
    : [];
  const townPassagesById = new Map(townPassages.map(({ id, passage }) => [id, passage]));
  const openedPerimeter = new Set(townPassages.map(({ passage }) =>
    passage.wallX + ',' + passage.wallY));
  // The B2 heath uses its own peat/lichen surface; neighboring hills keep
  // their existing grass. One tiled texture and the same single terrain mesh.
  const heathB2 = scenePlan.mapId === 'terra-b2' && scenePlan.biome === 'hills' && !settlement;
  const bannerTrail = scenePlan.mapId === 'banner-road-first-book'
    && scenePlan.biome === 'plains' && !settlement;
  // Native Terra plains/highlands should not inherit Swordhaven cobbles.
  // Reuse the already-tested dirt path atlases without changing road cells.
  const naturalTerraTrail = !settlement && /^terra-/.test(String(scenePlan.mapId || ''))
    && (scenePlan.biome === 'plains' || scenePlan.biome === 'hills') && !heathB2;
  // A2 coast, D5 marsh and F4 ash no longer inherit bright urban paving.
  // Use existing packed-earth atlases, without altering their ground texture
  // repeats or the authored collision/road-cell contract.
  const wildTrackStyle = !settlement && /^terra-/.test(String(scenePlan.mapId || ''))
    ? {
      coast: { texture: 'woodlandpath', tint: 0xffedd2 },
      marsh: { texture: 'heathpath', tint: 0xc3c6ae },
      ash: { texture: 'ashpath', tint: 0xffffff },
    }[scenePlan.biome] : null;
  const naturalPath = bannerTrail || heathB2 || naturalTerraTrail || Boolean(wildTrackStyle);
  const marshFloor = !settlement && /^terra-/.test(String(scenePlan.mapId || ''))
    && scenePlan.biome === 'marsh';
  const earth = material(heathB2 || marshFloor ? 0xffffff : (biome?.ground ?? (forest ? 0xaebc9e : 0xffffff)), {
    // Native Terra plains/hills need softer, smaller mottling than the
    // woodland meadow of authored Banner Road. Both share one terrain mesh
    // and seven broad repeats, but use distinct cached 128px atlas kinds so
    // refining the native field cannot silently change Banner Road.
    // B2 heath, settlement grass and other biome materials stay untouched.
    map: bannerTrail ? terraGroundTexture('meadow', 7)
      : naturalTerraTrail ? terraGroundTexture('terrafield', 7)
      : marshFloor ? terraGroundTexture('marshpeat', 9)
      : heathB2 ? terraGroundTexture('heath')
      : biome?.texture ? terraGroundTexture(biome.texture) : swordhavenGrassTexture(),
  });
  if (bannerTrail) applyBannerMeadowSurface(earth);
  const stone = village ? village.stone
    : material(biome?.rock ?? (roadMap ? 0x8f8a7e : 0xb9b09f), { map: swordhavenSurfaceTexture('masonry') });
  // Real wilderness gets packed-earth paths rather than Swordhaven's cream
  // cobbles. Existing pixel atlases and one shared road InstancedMesh keep
  // the identical draw-call and memory budget, with no cobble normal relief.
  // Banner Road and B2 retain their bespoke textures and tints untouched.
  const paver = material(naturalPath ? (wildTrackStyle?.tint ?? 0xffffff)
    : (roadMap ? 0xcabfa6 : 0xddd3bf), {
    map: wildTrackStyle ? chroniclesPixelTexture(wildTrackStyle.texture)
      : bannerTrail ? chroniclesPixelTexture('bannertrack')
      : naturalTerraTrail && scenePlan.biome === 'plains'
      ? chroniclesPixelTexture('woodlandpath')
      : heathB2 || naturalTerraTrail
        ? chroniclesPixelTexture('heathpath') : swordhavenSurfaceTexture('cobble'),
    ...(settlement ? {
      normalMap: swordhavenSurfaceNormalTexture('cobble'),
      normalScale: new THREE.Vector2(0.72, 0.72),
    } : {}),
  });
  if (bannerTrail) {
    applyBannerCartWear(paver);
    applyBannerRoadBend(paver);
  } else if (wildTrackStyle) {
    applyWildTrackErosion(paver);
  }
  const timber = material(0x4d3424);

  const plaque = material(0xc4aa70, { metalness: 0.47, roughness: 0.45 });

  const skyTint = biome?.sky ?? (forest ? 0x9fb8a4 : 0xb4d4df);
  // Banner Road's distant trees used to stay perfectly crisp until 55m:
  // at first-person height they read as one flat wall of foliage. A mild
  // sage-tinted atmospheric perspective starts *beyond* nearby encounters,
  // separating distant tree crowns from the foreground without a fog plane,
  // particles, additional lights, draw calls or any weather state changes.
  // Matching the background to the fog prevents an abrupt horizon seam.
  // Coarse devices retain a slightly longer clear view for navigation.
  const horizonTint = bannerTrail
    ? new THREE.Color(skyTint).lerp(new THREE.Color(0x91aa98), 0.28)
    : new THREE.Color(skyTint);
  scene.background = horizonTint.clone();
  scene.fog = bannerTrail
    ? new THREE.Fog(horizonTint, coarsePointer ? 34 : 28,
      coarsePointer ? 110 : 96)
    : forest
      ? new THREE.Fog(skyTint, 14, Math.max(width, height) * CELL * 0.95)
      : new THREE.Fog(skyTint, 55, Math.max(width, height) * CELL * 1.65);
  const sunDirection = new THREE.Vector3(-25, 30, -65).normalize();
  const skyDome = createSwordhavenSkyDome(sunDirection, coarsePointer, { woodland: bannerTrail });
  // Swordhaven already creates these weather-aware cloud banks, but the
  // meadow never did: changing its bank opacity was a no-op. Reuse the same
  // procedural cloud atlas, with 4 sprites on mobile / 8 on desktop.
  // They are visual sky decoration, not lights, colliders or map content.
  // Their FINAL daytime opacity belongs to chroniclesExteriorDaylight.sync:
  // writing it here is overwritten before the first visible frame.
  if (bannerTrail) {
    addSwordhavenClouds(skyDome, coarsePointer, { woodland: true });
    skyDome.add(createBannerRoadDistantRidge(coarsePointer));
  } else if (naturalTerraTrail && scenePlan.biome === 'hills') {
    skyDome.add(createTerraHighlandMassif(coarsePointer));
  }
  scene.add(skyDome);
  if (bannerTrail && width === 21 && height === 15) {
    scene.add(createBannerWoodlandMist(sceneCenter, coarsePointer));
    const skyline = createBannerCitySkyline({ grid, center: sceneCenter, coarsePointer });
    if (skyline) scene.add(skyline);
  }
  // Book One shopfronts need a directional key to reveal dressed stone,
  // projecting eaves and recessed windows. Leave wilderness lighting intact.
  // Mobile keeps its existing no-shadow budget and the same light count.
  const skyFill = settlement ? 1.12 : 1.4;
  const sunKey = settlement ? (coarsePointer ? 1.56 : 1.88)
    : (coarsePointer ? 1.18 : 1.55);
  const ambient = !settlement && /^terra-/.test(String(scenePlan.mapId || ''))
    && Object.hasOwn(TERRA_AMBIENT_PIGMENTS, scenePlan.biome)
    ? TERRA_AMBIENT_PIGMENTS[scenePlan.biome] : null;
  scene.add(new THREE.HemisphereLight(
    ambient?.sky ?? 0xd4e9ff, ambient?.ground ?? 0x60734b, skyFill,
  ));
  const sunlight = new THREE.DirectionalLight(0xffe6ba, sunKey);
  sunlight.name = 'chronicles-campaign-sun';
  sunlight.position.copy(sunDirection).multiplyScalar(75);
  sunlight.castShadow = !coarsePointer;
  if (!coarsePointer) {
    sunlight.shadow.mapSize.set(512, 512);
    sunlight.shadow.camera.left = -42;
    sunlight.shadow.camera.right = 42;
    sunlight.shadow.camera.top = 42;
    sunlight.shadow.camera.bottom = -42;
  }
  scene.add(sunlight);
  // Terra's wilds are dressed per biome (boulders, pines, reeds, basalt...)
  // instead of stone blocks, and continue past the edge of the map.
  const wilds = !settlement && chroniclesTerraSceneryBiomes().includes(scenePlan.biome) && !forest;
  // A forest continues past the playable grid so its gaps never show the void.
  const margin = forest ? FOREST_MARGIN_CELLS * 2 : wilds ? TERRA_SCENERY_MARGIN * 2 : 0;
  // C3 only: a coarse, static forest-floor shade field. Sample the actual
  // blocked woodland roots, not the repeating meadow atlas, so the clearing
  // retains sunlight while the forest edge gains continuous soft depth.
  // The playable area remains flat. The non-playable scenery ring gains
  // low distant relief on the existing vertices; UVs, atlas, topology,
  // footprint, material count and single draw call remain unchanged.
  // C3 cardinal screenshots show flat polygons and horizontal sampling
  // bands in the nearest 8m terrain triangles, even with stock material
  // and anisotropy disabled. Split at half-cell intervals so triangles
  // touching the camera plane do not extend into the visible foreground.
  // Keep the exact same footprint, UV scale, material and draw batch.
  const denseBannerTerrain = bannerTrail && width === 21 && height === 15;
  const terrainSegments = cells => denseBannerTerrain ? cells * 2
    : rookwoodGround ? cells : bannerTrail ? Math.ceil(cells / 2) : 1;
  const terrainGeometry = new THREE.BoxGeometry(
    (width + margin) * CELL, 0.25, (height + margin) * CELL,
    terrainSegments(width + margin), 1, terrainSegments(height + margin),
  );
  if (bannerTrail) {
    const positions = terrainGeometry.getAttribute('position');
    const colors = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i += 1) {
      const rawX = positions.getX(i) / CELL + sceneCenter.x;
      const rawY = positions.getZ(i) / CELL + sceneCenter.y;
      if (positions.getY(i) > 0 && width === 21 && height === 15) {
        positions.setY(i, positions.getY(i)
          + chroniclesBannerHorizonRise(rawX, rawY, width, height));
      }
      const x = THREE.MathUtils.clamp(rawX, 0, width - 1);
      const y = THREE.MathUtils.clamp(rawY, 0, height - 1);
      const distance = chroniclesBannerMeadowRootDistance(grid, x, y);
      const gatewayShade = width === 21 && height === 15
        ? chroniclesBannerGatewayShade(positions.getX(i), positions.getZ(i)) : 0;
      const shade = chroniclesBannerMeadowRootShade(distance)
        + (width === 21 && height === 15
          ? chroniclesBannerWoodlandDensityShade(grid, x, y, distance) : 0);
      // Warm the open clearings relative to the cooler forest floor.
      // Preserve the original red-channel shadow field and neutral roots.
      const dryness = width === 21 && height === 15
        ? chroniclesBannerMeadowDryness(x, y, distance) : 0;
      const freshness = width === 21 && height === 15
        ? chroniclesBannerMeadowFreshness(x, y, distance) : 0;
      // Fresher grass is slightly deeper and cooler, never cyan. Retain
      // the underlying texture detail and root-shadow field.
      colors[i * 3] = 1 - shade - freshness * 0.095 - gatewayShade * 0.12;
      colors[i * 3 + 1] = 1 - shade * 0.80 - dryness * 0.07 - freshness * 0.025 - gatewayShade * 0.09;
      colors[i * 3 + 2] = 1 - shade * 0.65 - dryness * 0.18 - gatewayShade * 0.06;
    }
    terrainGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    positions.needsUpdate = true;
    terrainGeometry.computeVertexNormals();
    terrainGeometry.computeBoundingBox();
    terrainGeometry.computeBoundingSphere();
    earth.vertexColors = true;
  }
  if (rookwoodGround) {
    // Static canopy occlusion and brownish needle litter near real tree
    // roots. Clearings retain their original grass; no physical relief.
    const positions = terrainGeometry.getAttribute('position');
    const colors = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i++) {
      const rawX = positions.getX(i) / CELL + sceneCenter.x;
      const rawY = positions.getZ(i) / CELL + sceneCenter.y;
      const outside = rawX < -0.5 || rawX > width - 0.5
        || rawY < -0.5 || rawY > height - 0.5;
      const distance = outside ? 0 : chroniclesBannerMeadowRootDistance(grid, rawX, rawY);
      const shade = 1 - THREE.MathUtils.smoothstep(distance, 0.35, 1.65);
      colors[i * 3] = 1 - 0.17 * shade;
      colors[i * 3 + 1] = 1 - 0.32 * shade;
      colors[i * 3 + 2] = 1 - 0.23 * shade;
    }
    terrainGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    earth.vertexColors = true;
  }
  const terrain = new THREE.Mesh(terrainGeometry, earth);
  terrain.name = 'chronicles-campaign-terrain';
  terrain.position.y = -0.19;
  terrain.receiveShadow = true;
  scene.add(terrain);
  if (bannerTrail) {
    const banks = createBannerEarthBanks({ grid, center: sceneCenter, terrain, coarsePointer });
    if (banks) scene.add(banks);
  }
  // Sample the rendered triangles, not the continuous design function:
  // coarse terrain interpolation is authoritative for scenery placement.
  // This runs only during construction, never during a frame.
  let groundOffset = null;
  if (bannerTrail && width === 21 && height === 15) {
    terrain.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 5, 0),
      new THREE.Vector3(0, -1, 0));
    const cache = new Map();
    groundOffset = (wx, wz) => {
      const x = wx / CELL + sceneCenter.x, y = wz / CELL + sceneCenter.y;
      if (x >= 0 && x <= width - 1 && y >= 0 && y <= height - 1) return 0;
      const key = wx + ',' + wz;
      if (!cache.has(key)) {
        ray.ray.origin.set(wx, 5, wz);
        const hit = ray.intersectObject(terrain, false)[0];
        cache.set(key, hit ? Math.max(0, hit.point.y - (terrain.position.y + 0.125)) : 0);
      }
      return cache.get(key);
    };
  }

  // A forest has no paved axes: its paths are the gaps between trees.
  const roadCells = forest ? [] : visibleRoadCells(scenePlan, sceneCenter).filter(({ x, y }) => grid[y]?.[x] === '.');
  if (roadCells.length) {
    // Earth tracks meet lengthwise without artificial 8cm seams; urban
    // cobbles retain their mortar gaps. Neither changes the grid/collision.
    const roadSpan = naturalPath ? CELL : CELL * 0.98;
    // Preserve 4m longitudinal continuity, but narrow the straight Terra
    // wilderness corridors to 2.64m; intersections remain legible.
    const naturalStraightWidth = 0.66;
    const roads = new THREE.InstancedMesh(
      new THREE.BoxGeometry(roadSpan, 0.045, roadSpan), paver, roadCells.length,
    );
    const dummy = new THREE.Object3D();
    // Per-instance colour distinguishes districts without new geometry,
    // materials, draw calls or independent floor/collision masks.
    const roadTintZones = (Array.isArray(scenePlan.landscape?.roadTintZones)
      ? scenePlan.landscape.roadTintZones : [])
      .filter(zone => /^#[0-9a-f]{6}$/i.test(zone?.color || '')
        && [zone.minX, zone.maxX, zone.minY, zone.maxY].every(Number.isInteger)
        && zone.minX <= zone.maxX && zone.minY <= zone.maxY)
      .map(zone => ({ ...zone, tint: new THREE.Color(zone.color) }));
    const neutralTint = new THREE.Color(0xffffff);
    // Contextual pigment variation on B2's dirt track: moss grows next to
    // rocky banks, while open stretches stay a touch warmer. The road mesh,
    // matrices, walkable cells, and draw-call count are unchanged.
    const heathTrackTints = heathB2 ? {
      edge: ['#e5ebdf', '#e2e9dc', '#edf0e4'].map(hex => new THREE.Color(hex)),
      open: ['#ffffff', '#faf5e9', '#f3ede2', '#f7f1e7'].map(hex => new THREE.Color(hex)),
    } : null;
    // Reuse the existing single road InstancedMesh: broad 2x2-cell patches
    // of worn paving and faint moss near house walls stop the long streets
    // reading as one flat tan surface. An authored district tint is retained
    // as the base pigment rather than replaced by the procedural variation.
    const townStreetTints = settlement && scenePlan.mapId === 'swordhaven-first-book' ? {
      nearWalls: ['#f0ede4', '#e3e7de', '#eae3df', '#ece8df'].map(hex => new THREE.Color(hex)),
      open: ['#ffffff', '#f4f0e8', '#e7e4dc', '#f6f2e9'].map(hex => new THREE.Color(hex)),
    } : null;
    // The woodland track stays perfectly walkable. Edge moss and compacted
    // central tread vary pigments over several cells in the same batch.
    const bannerTrackTints = bannerTrail ? {
      edge: ['#e5e9df', '#e9e5d9', '#e3dfd5', '#f1eee5'].map(hex => new THREE.Color(hex)),
      center: ['#ffffff', '#f2ede4', '#ebe5dc', '#f7f2e8'].map(hex => new THREE.Color(hex)),
    } : null;
    const roadKeySet = bannerTrackTints
      ? new Set(roadCells.map(({ x, y }) => x + ',' + y)) : null;
    const layeredTint = new THREE.Color();
    roadCells.forEach(({ x, y }, index) => {
      const [wx, wz] = gridToWorld(x, y, sceneCenter);
      dummy.position.set(wx, 0.002, wz);
      dummy.scale.set(
        (bannerTrail || naturalTerraTrail || wildTrackStyle) && x === sceneCenter.x && y !== sceneCenter.y
          ? naturalStraightWidth : 1,
        1,
        (bannerTrail || naturalTerraTrail || wildTrackStyle) && y === sceneCenter.y && x !== sceneCenter.x
          ? naturalStraightWidth : 1,
      );
      dummy.updateMatrix();
      roads.setMatrixAt(index, dummy.matrix);
      if (roadTintZones.length || heathTrackTints || townStreetTints || bannerTrackTints) {
        const district = roadTintZones.find(zone =>
          x >= zone.minX && x <= zone.maxX && y >= zone.minY && y <= zone.maxY);
        const nearStone = (heathTrackTints || townStreetTints) && (
          grid[y - 1]?.[x] === '#' || grid[y + 1]?.[x] === '#'
          || grid[y]?.[x - 1] === '#' || grid[y]?.[x + 1] === '#'
        );
        const besideGrass = roadKeySet && (
          !roadKeySet.has((x - 1) + ',' + y) || !roadKeySet.has((x + 1) + ',' + y)
          || !roadKeySet.has(x + ',' + (y - 1)) || !roadKeySet.has(x + ',' + (y + 1))
        );
        const shades = heathTrackTints
          ? (nearStone ? heathTrackTints.edge : heathTrackTints.open)
          : townStreetTints
            ? (nearStone ? townStreetTints.nearWalls : townStreetTints.open)
            : bannerTrackTints
              ? (besideGrass ? bannerTrackTints.edge : bannerTrackTints.center)
              : null;
        // Larger correlated patches keep cobbles varied without turning
        // each four-metre road cell into a random checkerboard.
        const correlatedPatches = townStreetTints || bannerTrackTints;
        const tx = correlatedPatches ? Math.floor(x / 2) : x;
        const ty = correlatedPatches ? Math.floor(y / 2) : y;
        const mix = (Math.imul(tx + 29, 73856093) ^ Math.imul(ty + 17, 19349663)) >>> 0;
        const naturalTint = shades?.[mix % shades.length];
        // Preserve authored south-ward pigments and all existing B2 paths.
        // Initialise every instance, including those without district zones.
        const tint = district && townStreetTints && naturalTint
          ? layeredTint.copy(district.tint).multiply(naturalTint)
          : district?.tint || naturalTint || neutralTint;
        roads.setColorAt(index, tint);
      }
    });
    roads.instanceMatrix.needsUpdate = true;
    if (roads.instanceColor) roads.instanceColor.needsUpdate = true;
    roads.name = 'chronicles-campaign-road';
    roads.receiveShadow = true;
    if (bannerTrail) padBannerRoadBendBounds(roads);
    scene.add(roads);
    // Banner Road: low, irregular groundcover at the grass/paving seam.
    // One instanced batch, no collision mesh and no cover over the lane.
    if (bannerTrail) {
      const shoulders = createBannerRoadShoulders({
        grid, roadCells, center: sceneCenter, coarsePointer,
      });
      if (shoulders) scene.add(shoulders);
    }
    if (scenePlan.mapId === 'swordhaven-first-book' && settlement) {
      // A single, sparse batch floats just above authored road surfaces.
      // Purely decorative: no blocked tile, collision mask or puddle state.
      const puddles = createChroniclesTownRainPuddles({
        roadCells, sceneCenter, coarsePointer, gridToWorld,
      });
      if (puddles) scene.add(puddles);
    }
  }

  // Existing '#'-cell collision is visualized as stone embankment (one draw
  // call), not as unmarked floor. Do not scatter blockers on '.' terrain.
  let blocked = [];
  grid.forEach((row, y) => [...row].forEach((tile, x) => {
    if (tile === '#') blocked.push({ x, y });
  }));
  if (village) {
    // The city wall is an enclosing structure, not another loose street
    // blocker. Keep it in its own fixed batch: a combined street/perimeter
    // InstancedMesh can disappear as a whole under visibility culling, leaving
    // Swordhaven looking out onto empty sky. Use only solid edge tiles from
    // the authored collision map; no invisible or new barriers.
    const perimeter = blocked.filter(({ x, y }) =>
      x === 0 || y === 0 || x === width - 1 || y === height - 1);
    if (perimeter.length) {
      const solidPerimeter = perimeter.filter(({ x, y }) =>
        !openedPerimeter.has(x + ',' + y));
      const wall = new THREE.InstancedMesh(
        new THREE.BoxGeometry(CELL * 0.99, streetWallHeight, CELL * 0.99),
        stone, solidPerimeter.length,
      );
      wall.name = 'chronicles-campaign-town-perimeter';
      wall.frustumCulled = false; // The enclosure must not vanish while turning.
      wall.castShadow = !coarsePointer;
      wall.receiveShadow = true;
      const merlonCells = perimeter.filter(({ x, y }) => (x + y) % 2 === 0);
      const merlons = new THREE.InstancedMesh(
        new THREE.BoxGeometry(CELL * 0.72, 0.76, CELL * 0.72),
        stone, merlonCells.length,
      );
      merlons.name = 'chronicles-campaign-town-battlements';
      merlons.frustumCulled = false;
      merlons.castShadow = !coarsePointer;
      merlons.receiveShadow = true;
      const dummy = new THREE.Object3D();
      for (const [index, { x, y }] of solidPerimeter.entries()) {
        const [wx, wz] = gridToWorld(x, y, sceneCenter);
        dummy.position.set(wx, streetWallHeight / 2 - 0.04, wz);
        dummy.updateMatrix();
        wall.setMatrixAt(index, dummy.matrix);
      }
      merlonCells.forEach(({ x, y }, index) => {
        const [wx, wz] = gridToWorld(x, y, sceneCenter);
        dummy.position.set(wx, streetWallHeight + 0.34, wz);
        dummy.updateMatrix();
        merlons.setMatrixAt(index, dummy.matrix);
      });
      wall.instanceMatrix.needsUpdate = true;
      merlons.instanceMatrix.needsUpdate = true;
      scene.add(wall, merlons);
      townPassages.forEach(({ id, passage }) => {
        const [wx, wz] = gridToWorld(passage.wallX, passage.wallY, sceneCenter);
        const infill = new THREE.Group();
        infill.name = 'chronicles-town-gate-passage-' + id;
        infill.position.set(wx, 0, wz);
        infill.rotation.y = passage.yaw;
        buildChroniclesTownWallOpening(infill, {
          wallHeight: streetWallHeight, stone, coarsePointer, depth: CELL * 0.99,
        });
        scene.add(infill);
      });
      // Never draw the same masonry twice (depth flicker/z-fighting).
      const edge = new Set(perimeter.map(({ x, y }) => x + ',' + y));
      blocked = blocked.filter(({ x, y }) => !edge.has(x + ',' + y));
    }
  }
  if (village) {
    const town = new THREE.Group();
    town.name = 'chronicles-campaign-town';
    const houses = settlementHouseBlocks(grid, width, height);
    const houseCells = new Set();
    const contentAt = new Map((scenePlan.content || [])
      .filter(entry => entry.position && String(entry.visualType || '').startsWith('building-'))
      .map(entry => [entry.position.x + ',' + entry.position.y, entry.visualType.slice('building-'.length)]));
    let homeIndex = 0;
    houses.forEach((block, index) => {
      block.cells.forEach(({ x, y }) => houseCells.add(x + ',' + y));
      const facing = settlementHouseFacing(block, grid, sceneCenter);
      const door = facing.door;
      const styleId = contentAt.get(door.x + ',' + door.y);
      const style = TOWN_BUILDING_STYLES[styleId] || TOWN_HOME_STYLES[homeIndex++ % TOWN_HOME_STYLES.length];
      const { root } = buildSwordhavenHouse(
        { id: 'first-book-' + (styleId || 'home') + '-' + index, x: block.cx, y: block.cy,
          roof: style.roof, emblem: style.emblem, label: style.label, serviceStyle: styleId },
        village, coarsePointer, new Set(), sceneCenter,
      );
      root.rotation.y = facing.yaw;
      town.add(root);
    });
    // A lone interior blocker is the town fountain, which fits one 4×4 m cell.
    blocked.forEach(({ x, y }) => {
      if (x <= 0 || y <= 0 || x >= width - 1 || y >= height - 1 || houseCells.has(x + ',' + y)) return;
      const neighbours = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => grid[y + dy]?.[x + dx] === '#');
      if (neighbours.length) return;
      const fountain = buildSwordhavenFountain(village);
      if (scenePlan.mapId === 'swordhaven-first-book') {
        dressSwordhavenTieredFountain(fountain, village, { coarsePointer });
      }
      const [wx, wz] = gridToWorld(x, y, sceneCenter);
      fountain.position.set(wx, 0, wz);
      town.add(fountain);
      houseCells.add(x + ',' + y);
    });
    blocked = blocked.filter(({ x, y }) => !houseCells.has(x + ',' + y));
    addSettlementPlasterFrontages(town, {
      grid, blocked, center: sceneCenter, wallHeight: streetWallHeight,
      zones: scenePlan.landscape?.facadeZones,
    });
    addSettlementStreetFacades(town, {
      grid, blocked, center: sceneCenter, wallHeight: streetWallHeight,
      zones: scenePlan.landscape?.facadeZones,
      swordhavenWindows: scenePlan.mapId === 'swordhaven-first-book',
    });
    // Only Swordhaven gets the mock-inspired hooded windows and planted
    // residential sills; use the same grid-derived faces as the real windows.
    // Geometry is instanced and elevated, with no collision or new lights.
    if (scenePlan.mapId === 'swordhaven-first-book') {
      dressSwordhavenStreetWindows(town, {
        faces: settlementStreetFacingFaces({
          grid, blocked, zones: scenePlan.landscape?.facadeZones,
        }),
        center: sceneCenter, wallHeight: streetWallHeight, coarsePointer,
      });
      // Four narrow, genuinely walkable southern passages have clotheslines
      // anchored to their real opposing walls. Fabric clears player height,
      // stays non-interactive, and adds only two batched draw calls.
      dressSwordhavenAlleyLaundry(town, { grid, center: sceneCenter });
    }
    addSettlementTimberFrontages(town, {
      grid, blocked, center: sceneCenter, wallHeight: streetWallHeight,
      zones: scenePlan.landscape?.facadeZones,
      lanterns: scenePlan.landscape?.wallLanterns,
      upperTrusses: scenePlan.mapId === 'swordhaven-first-book',
    });
    addSettlementWallLanterns(town, {
      grid, blocked, center: sceneCenter,
      placements: scenePlan.landscape?.wallLanterns,
    });
    addSettlementRoofRuns(town, {
      grid, blocked, center: sceneCenter, wallHeight: streetWallHeight,
      runs: scenePlan.landscape?.roofRuns,
      trimTimber: scenePlan.mapId === 'swordhaven-first-book' ? village.timber : null,
      trimStucco: scenePlan.mapId === 'swordhaven-first-book' ? village.plaster : null,
    });
    // Trees stand outside the town wall so no walkable cell gains a blocker.
    TOWN_TREE_CELLS(width, height).forEach(([x, y], index) => {
      const [wx, wz] = gridToWorld(x, y, sceneCenter);
      buildSwordhavenTree(town, wx, wz, village, coarsePointer, index);
    });
    // Clouds belong to the camera-following sky, never the town geometry.
    addSwordhavenClouds(skyDome, coarsePointer);
    scene.add(town);
  }
  if (blocked.length && forest) {
    const outskirts = [];
    for (let y = -FOREST_MARGIN_CELLS; y < height + FOREST_MARGIN_CELLS; y += 1) {
      for (let x = -FOREST_MARGIN_CELLS; x < width + FOREST_MARGIN_CELLS; x += 1) {
        if (x < 0 || y < 0 || x >= width || y >= height) outskirts.push({ x, y });
      }
    }
    scene.add(buildForestCanopy([...blocked, ...outskirts], sceneCenter, {
      coarsePointer, organic: scenePlan.mapId === 'rookwood-first-book', grid,
    }));
  } else if (wilds) {
    // Blocked cells become scenery; collision is still the grid alone.
  } else if (blocked.length) {
    // Urban solids become full-height house walls, not knee-high embankments.
    // One instanced batch still draws all non-house blockers.
    const barrier = new THREE.InstancedMesh(new THREE.BoxGeometry(CELL * 0.98, streetWallHeight, CELL * 0.98), stone, blocked.length);
    const dummy = new THREE.Object3D();
    blocked.forEach(({ x, y }, i) => {
      const [wx, wz] = gridToWorld(x, y, sceneCenter);
      dummy.position.set(wx, streetWallHeight / 2 - 0.04, wz);
      dummy.updateMatrix();
      barrier.setMatrixAt(i, dummy.matrix);
    });
    barrier.instanceMatrix.needsUpdate = true;
    barrier.name = 'chronicles-campaign-visible-blockers';
    barrier.castShadow = !coarsePointer;
    barrier.receiveShadow = true;
    scene.add(barrier);
  }

  if (forest && scenePlan.mapId === 'rookwood-first-book') {
    const canopy = scene.getObjectByName('chronicles-campaign-forest');
    if (canopy) tintRookwoodGroves(canopy, sceneCenter);
  }

  if (!settlement && (wilds || forest)) {
    const terraScenery = buildTerraScenery({
      grid, center: sceneCenter, biome: forest ? 'forest' : scenePlan.biome, mapId: scenePlan.mapId, scenery: scenePlan.scenery,
      coarsePointer, groundOffset,
      meadowHabitat: bannerTrail && width === 21 && height === 15 ? (x, y) => {
        const distance = chroniclesBannerMeadowRootDistance(grid, x, y);
        return {
          dry: chroniclesBannerMeadowDryness(x, y, distance),
          fresh: chroniclesBannerMeadowFreshness(x, y, distance),
        };
      } : null,
      keepClear: [...roadCells, ...(scenePlan.content || []).map((entry) => entry.position).filter(Boolean)],
    });
    scene.add(terraScenery);
    if (bannerTrail && coarsePointer) {
      const contacts = createBannerRoadRootContacts(terraScenery, grid, sceneCenter);
      if (contacts) scene.add(contacts);
    }
  }

  const exitDefinitions = new Map((chroniclesMapById(scenePlan.mapId)?.exits || [])
    .map((exit) => [exit.id, exit]));
  const lookupDestinationMap = (id) => {
    const map = chroniclesMapById(id);
    return map?.id === id ? map : null;
  };
  const contentProps = [];
  for (const entry of scenePlan.content || []) {
    if (!entry.position || !['exit', 'lore', 'pickup'].includes(entry.kind)) continue;
    // A second dialogue beat on an existing NPC has no body of its own.
    if (entry.visualType === 'rookwood-mourner-voice') continue;
    const [wx, wz] = gridToWorld(entry.position.x, entry.position.y, sceneCenter);
    const root = new THREE.Group();
    root.name = 'chronicles-campaign-content-' + entry.id;
    root.userData.chroniclesContentId = entry.id;
    root.position.set(wx, 0, wz);
    let activatedRoot = null;
    // Optional authored facing (0 N, 1 E, 2 S, 3 W) for characters and signs.
    const facing = [[0, -1], [1, 0], [0, 1], [-1, 0]][Number(entry.visualFacing)];
    if (facing) root.rotation.y = Math.atan2(facing[0], facing[1]);
    if (entry.visualType === 'name-oak') {
      activatedRoot = buildNameOak(root, { timber, plaque, coarsePointer });
    } else if (entry.visualType === 'name-plaque') {
      buildNamePlaque(root, { timber, plaque });
    } else if (entry.visualType === 'notice-board') {
      // The authored contract sits beside the south-facing house wall, not in
      // the middle of Odo's shop approach. Collision still uses the map grid.
      root.position.z += 1.72;
      buildChroniclesTownNoticeBoard(root);
    } else if (entry.visualType === 'rookwood-mourner') {
      // 2.5D painted billboard; the procedural figure stays as fallback.
      const billboard = buildChroniclesSpriteBillboard('rookwood-mourner');
      if (billboard) {
        root.add(billboard);
        root.userData.updateChroniclesSprite = billboard.userData.updateChroniclesSprite;
      } else {
        buildMourner(root);
      }
    } else if (entry.kind === 'lore' && chroniclesHasSpriteBillboard(entry.visualType)) {
      // Any other painted character (a troll's friend, a ghost) by its sheet.
      const billboard = buildChroniclesSpriteBillboard(entry.visualType);
      root.add(billboard);
      root.userData.updateChroniclesSprite = billboard.userData.updateChroniclesSprite;
    } else if (entry.visualType === 'sewer-grate') {
      // A town's dungeon mouth: iron grate in a stone ring, flush with the road.
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, 0.12, 12), stone);
      ring.position.y = 0.06;
      root.add(ring);
      const iron = material(0x2b2b30, { metalness: 0.6, roughness: 0.55 });
      for (let bar = -3; bar <= 3; bar += 1) {
        const rod = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.5), iron);
        rod.position.set(bar * 0.22, 0.14, 0);
        root.add(rod);
      }
      const cross = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.1), iron);
      cross.position.y = 0.16;
      root.add(cross);
    } else if (entry.visualType === 'dungeon-arch') {
      // A dungeon mouth in the open: two pillars, a lintel and the dark inside.
      for (const side of [-1, 1]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 3.1, 0.55), stone);
        pillar.position.set(side * 1.15, 1.55, 0);
        root.add(pillar);
      }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.5, 0.65), stone);
      lintel.position.y = 3.3;
      const dark = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 3.0), material(0x050403, { side: THREE.DoubleSide }));
      dark.position.set(0, 1.5, 0);
      root.add(lintel, dark);
    } else if (entry.visualType === 'chest') {
      const chest = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.6, 0.7), timber);
      chest.position.y = 0.3;
      const lid = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.22, 0.74), timber);
      lid.position.y = 0.71;
      const band = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.1, 0.76), plaque);
      band.position.y = 0.6;
      root.add(chest, lid, band);
    } else if (entry.visualType === 'signpost') {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.2, 6), timber);
      post.position.y = 1.1;
      const board = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.42, 0.08), timber);
      board.position.set(0.35, 1.85, 0);
      board.rotation.z = -0.06;
      root.add(post, board);
    } else if (entry.visualType === 'frozen-beacon') {
      // One recognisable, authored lighthouse in F1, not a roadside lamp.
      // The whole silhouette fits a single authored walkable cell: the
      // collision grid stays untouched and all light comes from world flags.
      const frostStone = material(0xb5c5c9, {
        map: swordhavenSurfaceTexture('masonry'), roughness: 0.93,
      });
      const coldSlate = material(0x344657, { roughness: 0.87 });
      const darkMetal = material(0x23303d, { metalness: 0.57, roughness: 0.46 });
      const weatheredBronze = material(0xb79b65, { metalness: 0.47, roughness: 0.43 });
      const addCylinder = (top, bottom, height, y, finish, segments = 12) => {
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, segments), finish);
        mesh.position.y = y;
        root.add(mesh);
        return mesh;
      };
      // Battered foundation, tapered stone tower and its three weather-beaten
      // bands provide a tall silhouette and clear scale even at six tiles.
      addCylinder(1.31, 1.45, 0.8, 0.4, coldSlate);
      addCylinder(0.91, 1.2, 6.8, 3.79, frostStone);
      addCylinder(1.19, 1.24, 0.27, 1.18, coldSlate);
      addCylinder(1.07, 1.12, 0.22, 3.63, coldSlate);
      addCylinder(0.98, 1.03, 0.23, 6.68, coldSlate);
      // A door towards the approaching company and two narrow arrow-slit
      // windows: they make this a building rather than a stack of cylinders.
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.58, 0.74), darkMetal);
      door.position.set(-1.24, 0.87, 0);
      root.add(door);
      for (const y of [3.04, 5.35]) {
        const window = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.8, 0.28), darkMetal);
        window.position.set(-1.05 + (y > 4 ? 0.09 : 0), y, 0);
        root.add(window);
      }
      // Lantern gallery: bronze deck, upright cage, coloured glass and a
      // broad slate roof. The top is high enough to read on both mobile/PC.
      addCylinder(1.45, 1.25, 0.3, 7.34, weatheredBronze);
      addCylinder(1.55, 1.55, 0.12, 7.57, coldSlate);
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 1.45, 12),
        material(0x6e96a9, { transparent: true, opacity: 0.72,
          emissive: 0x101f2a, emissiveIntensity: 0.2 }));
      glass.position.y = 8.38;
      root.add(glass);
      for (let index = 0; index < 8; index += 1) {
        const angle = (index * Math.PI) / 4;
        const upright = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 1.55, 6), darkMetal);
        upright.position.set(Math.cos(angle) * 1.09, 8.37, Math.sin(angle) * 1.09);
        root.add(upright);
      }
      addCylinder(1.38, 1.13, 0.19, 9.2, weatheredBronze);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.63, 0.95, 12), coldSlate);
      roof.position.y = 9.72;
      root.add(roof);
      addCylinder(0.12, 0.15, 0.43, 10.39, weatheredBronze, 8);
      // The visible light is a child of the existing activatedRoot contract,
      // so it automatically follows the saved choice without introducing a
      // second light state or animation clock.
      activatedRoot = new THREE.Group();
      activatedRoot.name = 'chronicles-f1-beacon-lit';
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.78, 12, 10),
        material(0xffefb0, { emissive: 0xffbc52, emissiveIntensity: 1.6 }));
      lamp.position.y = 8.4;
      const halo = new THREE.Mesh(new THREE.SphereGeometry(1.5, 12, 10),
        material(0xfedc80, { transparent: true, opacity: 0.28,
          emissive: 0xffc867, emissiveIntensity: 0.5, depthWrite: false }));
      halo.position.y = 8.4;
      // Procedural soft bloom: a small alpha texture keeps the distant
      // lantern readable on mobile without an opaque square or fake collider.
      const flareSize = 48;
      const flarePixels = new Uint8Array(flareSize * flareSize * 4);
      for (let py = 0; py < flareSize; py += 1) {
        for (let px = 0; px < flareSize; px += 1) {
          const dx = (px + 0.5 - flareSize / 2) / (flareSize / 2);
          const dy = (py + 0.5 - flareSize / 2) / (flareSize / 2);
          const radius = Math.sqrt(dx * dx + dy * dy);
          const alpha = Math.pow(Math.max(0, 1 - radius), 1.45);
          const i = (py * flareSize + px) * 4;
          flarePixels[i] = 255;
          flarePixels[i + 1] = 214;
          flarePixels[i + 2] = 140;
          flarePixels[i + 3] = Math.round(alpha * 237);
        }
      }
      const texture = new THREE.DataTexture(flarePixels, flareSize, flareSize, THREE.RGBAFormat);
      texture.needsUpdate = true;
      const flare = new THREE.Sprite(new THREE.SpriteMaterial({
        map: texture, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, fog: false,
      }));
      flare.name = 'chronicles-f1-beacon-distance-bloom';
      flare.position.y = 8.4;
      flare.scale.set(9, 9, 1);
      const lanternLight = new THREE.PointLight(0xffc76d, coarsePointer ? 70 : 52, 28, 2);
      lanternLight.name = 'chronicles-f1-beacon-stone-wash';
      lanternLight.position.y = 8.4;
      activatedRoot.add(lamp, halo, flare, lanternLight);
      activatedRoot.visible = false;
      root.add(activatedRoot);
    } else if (entry.visualType === 'shrine') {
      const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 0.7, 10), stone);
      basin.position.y = 0.35;
      const water = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 10),
        material(0x6fb4e0, { emissive: 0x1d5f8a, emissiveIntensity: 0.6 }));
      water.position.y = 0.72;
      root.add(basin, water);
    } else if (entry.kind === 'exit') {
      // Boundary architecture is governed by BOTH sides of the transition.
      // An exit from Swordhaven must look like a wall gate, not a trail sign.
      const passage = townPassagesById.get(entry.id);
      if (passage) {
        root.rotation.y = passage.yaw;
        const gateway = new THREE.Group();
        gateway.name = 'chronicles-town-gate-threshold';
        gateway.position.z = -CELL / 2; // align with the city wall's inside face
        buildChroniclesExteriorExit(gateway, {
          style: 'settlement', stone, timber, plaque, coarsePointer,
        });
        root.add(gateway);
        // A small visual-only causeway continues outside the wall. No collider,
        // no additional walkable cell, and no change to the transition action.
        const roadThroughGate = new THREE.Mesh(
          new THREE.BoxGeometry(2.42, 0.04, CELL * 2.6), paver,
        );
        roadThroughGate.name = 'chronicles-town-gate-outbound-road';
        roadThroughGate.position.set(0, 0.015, -CELL * 1.75);
        roadThroughGate.receiveShadow = true;
        root.add(roadThroughGate);
        // Pure scenery beyond the north/south/east/west wall: the road now
        // leads into a meadow and distant relief instead of empty sky.
        if (scenePlan.mapId === 'swordhaven-first-book') {
          buildChroniclesTownGateVista(root, { earth, coarsePointer });
        }
        root.userData.chroniclesExitGatewayStyle = 'settlement';
      } else {
        // Local -Z points outward, just as it does for carved town gates.
        // Reuse the actual perimeter wall rather than treating east/west
        // alike or leaving a south-facing entrance pointing north.
        const boundary = chroniclesTownWallPassage(entry, grid);
        if (boundary) root.rotation.y = boundary.yaw;
        else if (entry.position.x <= 1 || entry.position.x >= width - 2) root.rotation.y = Math.PI / 2;
        const style = chroniclesExteriorExitKind(
          exitDefinitions.get(entry.id), lookupDestinationMap, {
            regionKind: scenePlan.regionKind,
          },
        );
        // A wilderness-to-city threshold is a sealed entrance set into the
        // perimeter wall. City-side exits still display an open passage.
        buildChroniclesExteriorExit(root, {
          style, stone, timber, plaque, coarsePointer,
          closedApproach: style === 'settlement' && !settlement,
        });
        // Keep the logical interaction root on the walkable threshold,
        // but move its visible gateway to the outer edge of that cell.
        // Sealed city approaches already apply this offset internally.
        if (!(style === 'settlement' && !settlement)
          && chroniclesTownWallPassage(entry, grid)) {
          for (const child of root.children) child.position.z -= CELL / 2;
        }
      }
    } else if ((!village || !String(entry.visualType || '').startsWith('building-'))
      && !(scenePlan.mapId === 'swordhaven-first-book' && entry.id === 'sealed-order')) {
      // Swordhaven's sealed order is a quest interaction anchor outside the
      // armeria, not a freestanding monument. Keep its root registered below
      // without planting a blank stone pedestal in the shop approach.
      // Town services already have authored shopfronts, doorways and emblems
      // on their buildings. Do not plant the generic stone debug-like marker
      // directly in front of an otherwise recognizable establishment.
      // Keep the content root and ID registered for interaction by cell.
      const marker = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.64, 1.05, 8), stone);
      marker.position.y = 0.53;
      const emblem = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.12), plaque);
      emblem.position.set(0, 0.76, 0.57);
      root.add(marker, emblem);
    }
    root.visible = entry.visible !== false;
    scene.add(root);
    contentProps.push({ id: entry.id, kind: entry.kind, root, activatedRoot, phase: 0 });
  }

  // Overworld enemies are real, visible bodies on their authored cells, with
  // the same model registry and runtime animation contract as dungeons.
  const enemyDefinitions = scenePlan.enemies || [];
  const enemies = {};
  enemyDefinitions.forEach((definition) => {
    const enemy = buildChroniclesEnemyVisual(definition.visualType || definition.id, { coarsePointer, sprites: true })?.model;
    if (!enemy) return;
    const [ex, ez] = gridToWorld(definition.x, definition.y, sceneCenter);
    enemy.position.set(ex, 0, ez);
    const authoredScale = Number(definition.visualScale);
    enemy.scale.setScalar(Number.isFinite(authoredScale) ? authoredScale : 1.08);
    enemy.rotation.y = Math.PI;
    enemy.userData.chroniclesBaseYaw = enemy.rotation.y;
    enemy.userData.chroniclesBaseScale = enemy.scale.x;
    enemy.userData.chroniclesTargetPosition = new THREE.Vector3(ex, 0, ez);
    enemies[definition.id] = enemy;
    scene.add(enemy);
  });

  return {
    enemies, enemyDefinitions,
    spectralChapel: new THREE.Group(),
    sigilMaterial: material(0x99866b),
    gateMaterial: material(0x74614b),
    gateRunes: [], torches: [], contentProps, sceneCenter, materialArt: null,
  };
}

const FOREST_MARGIN_CELLS = 3;

// Ground (multiplies the grass texture), rock and sky per Terra biome.
const TERRA_BIOMES = Object.freeze({
  plains: Object.freeze({ ground: 0xffffff, rock: 0xb9b09f, sky: 0xb4d4df }),
  hills: Object.freeze({ ground: 0xd8d0a0, rock: 0x9a8e78, sky: 0xbcd2dc }),
  marsh: Object.freeze({ ground: 0x8ea07c, rock: 0x5e6a52, sky: 0xa9b8ac }),
  coast: Object.freeze({ ground: 0xffffff, rock: 0x8a8478, sky: 0xa6d0ea, texture: 'sand' }),
  snow: Object.freeze({ ground: 0xffffff, rock: 0xd4dce4, sky: 0xdce6ee, texture: 'snow' }),
  ash: Object.freeze({ ground: 0xffffff, rock: 0x3e3634, sky: 0xc0a894, texture: 'ashland' }),
});

// Reflect the actual landscape in the existing hemispherical fill.
// Preserve light intensity and shadow budgets; no extra light source.
const TERRA_AMBIENT_PIGMENTS = Object.freeze({
  coast: Object.freeze({ sky: 0xd9ebf5, ground: 0x8a795e }),
  marsh: Object.freeze({ sky: 0xcbdcd8, ground: 0x66644c }),
  snow: Object.freeze({ sky: 0xdce9ff, ground: 0x8b9cab }),
  ash: Object.freeze({ sky: 0xe2d8d4, ground: 0x79635b }),
});

function terraGroundTexture(kind, repeat = 20) {
  const texture = chroniclesPixelTexture(kind);
  texture.repeat.set(repeat, repeat);
  return texture;
}

// A shop's style comes from the authored NPC standing at its door
// (`visualType: building-<style>`); unclaimed blocks are homes.
const TOWN_BUILDING_STYLES = Object.freeze({
  forge: Object.freeze({ roof: 0x8a4632, emblem: 'swords', label: 'ARMERÍA' }),
  armor: Object.freeze({ roof: 0x4a657e, emblem: 'shield', label: 'ARMADURAS' }),
  tavern: Object.freeze({ roof: 0x995e37, emblem: 'mug', label: 'TABERNA' }),
  temple: Object.freeze({ roof: 0x65758a, emblem: 'sun', label: 'TEMPLO' }),
  store: Object.freeze({ roof: 0x7a6a3c, emblem: 'sack', label: 'PROVISIONES' }),
  // Sage-glazed tiles distinguish the herbalist from the violet-roofed arcane guild.
  apothecary: Object.freeze({ roof: 0x5d8570, emblem: 'crystal', label: 'BOTICA' }),
  guild: Object.freeze({ roof: 0x3f4f8a, emblem: 'crystal', label: 'GREMIO' }),
  watch: Object.freeze({ roof: 0x5c3b38, emblem: 'shield', label: 'GUARDIA' }),
  // Civic silhouette and seal are distinct from the temple's sun and spire.
  hall: Object.freeze({ roof: 0x6e2e2a, emblem: 'civic', label: 'AYUNTAMIENTO' }),
});
const TOWN_HOME_STYLES = Object.freeze([
  Object.freeze({ roof: 0x7d4a36, emblem: 'home' }),
  Object.freeze({ roof: 0x5d6b52, emblem: 'home' }),
  Object.freeze({ roof: 0x6e5a74, emblem: 'home' }),
  Object.freeze({ roof: 0x8b5b3a, emblem: 'home' }),
]);

function TOWN_TREE_CELLS(width, height) {
  return [[-1, -1], [width, -1], [-1, height], [width, height],
    [-1, Math.floor(height / 2)], [width, Math.floor(height / 2)],
    [Math.floor(width / 4), -1], [Math.floor(width * 3 / 4), -1]];
}

// Deterministic per-cell jitter: the same map always grows the same forest.
function cellNoise(x, y, salt = 0) {
  const n = Math.sin((x * 127.1 + y * 311.7 + salt * 74.7)) * 43758.5453;
  return n - Math.floor(n);
}

// Impassable cells of a forest map are tree clumps, not stone blocks: the
// collision grid stays the single source of truth, only its dressing changes.
// Rookwood's original two perfect cones looked like identical stacked
// traffic cones. Two shared, low-poly irregular crown geometries retain
// the pixel-art atlas while breaking their straight silhouette and rim.
export function chroniclesRookwoodCrownGeometry(radius, height, phase = 0) {
  const geometry = new THREE.ConeGeometry(radius, height, 8, 3);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    const t = (y + height / 2) / height;
    const r = Math.hypot(x, z);
    const angle = Math.atan2(z, x);
    // The cap perimeter and side ring receive the same displacement.
    // The cap centre stays put and the apex has one common offset.
    const lobe = r > 1e-6 ? 0.90 + 0.10 * Math.sin(3 * angle + phase + t * 2) : 1;
    const profile = t < 0.5 ? 1 + 0.17 * Math.sin(t * Math.PI * 2) : 1 - 0.13 * Math.sin((t - 0.5) * Math.PI * 2);
    const ragged = r > 1e-6 ? radius * 0.10 * (r / radius)
      * Math.cos(3 * angle + phase) * (1 - t) : 0;
    positions.setXYZ(i, x * lobe * profile + radius * 0.10 * t * t,
      y + ragged, z * lobe * profile + radius * 0.06 * t * t);
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

// A handful of veteran pines are visual waypoints, not a fourth tree
// species or a new obstacle. Choose only interior blocked roots visible
// from a path and keep them separated so their silhouettes stay distinct.
function rookwoodAncientRoots(grid) {
  const candidates = [];
  for (let y = 1; y < grid.length - 1; y++) {
    for (let x = 1; x < grid[y].length - 1; x++) {
      if (grid[y][x] !== '#' || ![[1, 0], [-1, 0], [0, 1], [0, -1]]
        .some(([dx, dy]) => grid[y + dy]?.[x + dx] === '.')) continue;
      candidates.push({ x, y, score: cellNoise(x, y, 190) });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const selected = [];
  for (const cell of candidates) {
    if (selected.some(other => Math.hypot(other.x - cell.x, other.y - cell.y) < 4)) continue;
    selected.push(cell);
    if (selected.length === 4) break;
  }
  return new Set(selected.map(({ x, y }) => x + ',' + y));
}

function buildForestCanopy(blocked, center, { coarsePointer = false, organic = false, grid = [] } = {}) {
  const group = new THREE.Group();
  group.name = 'chronicles-campaign-forest';
  const perCell = coarsePointer ? 1 : 2;
  const count = blocked.length * perCell;
  const ancientRoots = organic ? rookwoodAncientRoots(grid) : new Set();
  const bark = chroniclesPixelTexture('bark');
  bark.repeat.set(2, 3); // ≈16 texels per metre around a trunk
  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.22, 0.34, 3.2, 7),
    material(0xffffff, { map: bark }),
    count,
  );
  const foliage = chroniclesPixelTexture('leaves');
  foliage.repeat.set(6, 2);
  const lower = new THREE.InstancedMesh(organic
    ? chroniclesRookwoodCrownGeometry(1.75, 3.4, 0.4)
    : new THREE.ConeGeometry(1.75, 3.4, 8), material(0xc8d6c0, { map: foliage }), count);
  const upper = new THREE.InstancedMesh(organic
    ? chroniclesRookwoodCrownGeometry(1.2, 2.7, 2.1)
    : new THREE.ConeGeometry(1.2, 2.7, 8), material(0xffffff, { map: foliage }), count);
  trunks.name = 'chronicles-forest-trunks';
  lower.name = 'chronicles-forest-lower-crowns';
  upper.name = 'chronicles-forest-upper-crowns';
  const dummy = new THREE.Object3D();
  let index = 0;
  blocked.forEach(({ x, y }) => {
    const [wx, wz] = gridToWorld(x, y, center);
    for (let k = 0; k < perCell; k += 1) {
      // Slow world-space drift groups neighboring roots into groves.
      // Paired desktop trees occupy opposite sides of the same cluster;
      // mobile retains the exact primary root rather than reshuffling it.
      // All roots remain well inside their original blocked cell.
      const angle = cellNoise(x, y, 182) * Math.PI * 2;
      const side = k === 0 ? 1 : -1;
      const separation = 0.52 + 0.22 * cellNoise(x, y, 183);
      const groveX = 0.40 * Math.sin(x * 0.53 + y * 0.31);
      const groveZ = 0.40 * Math.cos(y * 0.49 - x * 0.27);
      const ox = organic ? groveX + side * Math.cos(angle) * separation
        : (cellNoise(x, y, k) - 0.5) * (perCell > 1 ? 2.2 : 0.8);
      const oz = organic ? groveZ + side * Math.sin(angle) * separation
        : (cellNoise(y, x, k + 3) - 0.5) * (perCell > 1 ? 2.2 : 0.8);
      const scale = 0.85 + cellNoise(x, y, k + 7) * 0.5;
      const yaw = cellNoise(x, y, k + 11) * Math.PI * 2;
      dummy.rotation.set(0, yaw, 0);
      // Narrow spires, heavy mature crowns and younger trees share all
      // three batches. The footprint never exceeds the old crown radius.
      const age = organic ? cellNoise(x, y, k + 169) : 0.5;
      const ancient = k === 0 && ancientRoots.has(x + ',' + y);
      const profile = !organic ? [1, 1, 1, 1] : ancient
        ? [0.94, 1.25, 0.87, 1.40] : age < 0.34
          ? [0.70, 1, 0.72, 0.82] : age < 0.72
            ? [1, 0.92, 0.92, 1] : [0.82, 0.69, 0.80, 0.74];
      const [width, height, upperWidth, trunkWidth] = profile;
      const treeScale = ancient ? Math.max(scale, 1.12) : scale;
      const rise = treeScale * height;
      dummy.scale.set(treeScale * trunkWidth, rise, treeScale * trunkWidth);
      dummy.position.set(wx + ox, 1.6 * rise, wz + oz);
      dummy.updateMatrix();
      trunks.setMatrixAt(index, dummy.matrix);
      dummy.scale.set(treeScale * width, rise, treeScale * width);
      dummy.position.set(wx + ox, 4.1 * rise, wz + oz);
      dummy.updateMatrix();
      lower.setMatrixAt(index, dummy.matrix);
      dummy.scale.set(treeScale * upperWidth, rise, treeScale * upperWidth);
      dummy.rotation.y = yaw + (ancient ? 0.78 : organic ? 0.46 : 0);
      dummy.position.set(wx + ox, 5.7 * rise, wz + oz);
      dummy.updateMatrix();
      upper.setMatrixAt(index, dummy.matrix);
      index += 1;
    }
  });
  [trunks, lower, upper].forEach((mesh) => {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = !coarsePointer;
    mesh.receiveShadow = true;
    group.add(mesh);
  });
  return group;
}

// Correlated patches of cool firs and warm sun-exposed pines, rather than
// independent random colors that look like a confetti forest. Both crown
// layers use the same pigment, retaining their existing base-material contrast.
function tintRookwoodGroves(group, center) {
  const [trunks, lower, upper] = group.children;
  const cool = new THREE.Color('#b9d0be'), warm = new THREE.Color('#e7e1b6');
  const darkBark = new THREE.Color('#b9b1a3'), paleBark = new THREE.Color('#e3d4ba');
  const matrix = new THREE.Matrix4(), crown = new THREE.Color(), bark = new THREE.Color();
  for (let i = 0; i < trunks.count; i++) {
    trunks.getMatrixAt(i, matrix);
    const x = matrix.elements[12] / CELL + center.x;
    const y = matrix.elements[14] / CELL + center.y;
    const grove = 0.5 + 0.5 * Math.sin(x * 0.42 + y * 0.19) * Math.cos(y * 0.33 - x * 0.21);
    const detail = cellNoise(Math.round(x * 16), Math.round(y * 16), 173);
    const blend = 0.82 * grove + 0.18 * detail;
    crown.copy(cool).lerp(warm, blend);
    bark.copy(darkBark).lerp(paleBark, blend);
    trunks.setColorAt(i, bark);
    lower.setColorAt(i, crown);
    upper.setColorAt(i, crown);
  }
  [trunks, lower, upper].forEach(mesh => { mesh.instanceColor.needsUpdate = true; });
}

// The Oak of Names: a broad old tree whose empty cords fill with the
// recovered plaques once the side quest is resolved. Sized so that, seen
// from the adjacent cell, both the cords at eye level and the crown read.
function buildNameOak(root, { timber, plaque, coarsePointer = false }) {
  const bark = material(0x46311f);
  const leaves = material(0x56743a);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.62, 3.3, 10), bark);
  trunk.position.y = 1.65;
  trunk.castShadow = !coarsePointer;
  root.add(trunk);
  const crowns = [[0, 3.9, 0, 1.75], [-1.25, 3.45, 0.45, 1.2], [1.2, 3.55, -0.3, 1.25], [0.15, 3.3, 1.15, 1.05], [-0.2, 3.4, -1.15, 1.05]];
  crowns.forEach(([x, y, z, r]) => {
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leaves);
    crown.position.set(x, y, z);
    crown.castShadow = !coarsePointer;
    root.add(crown);
  });
  const rootFlare = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.0, 0.3, 10), timber);
  rootFlare.position.y = 0.15;
  root.add(rootFlare);

  // Three cords ring the trunk so they face the party from any approach.
  const cord = material(0xc9b88c);
  const hung = new THREE.Group();
  hung.name = 'chronicles-name-oak-plaques';
  const glowPlaque = plaque.clone();
  glowPlaque.emissive = new THREE.Color(0x8a5a12);
  glowPlaque.emissiveIntensity = 0.85;
  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2;
    const radius = 0.7;
    const x = Math.sin(angle) * radius;
    const z = Math.cos(angle) * radius;
    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.9, 4), cord);
    string.position.set(x, 2.15, z);
    root.add(string);
    const tablet = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.34, 0.05), glowPlaque);
    tablet.position.set(x, 1.62, z);
    tablet.rotation.y = angle;
    hung.add(tablet);
  }
  const shine = new THREE.PointLight(0xffd27a, 0.9, 5, 2);
  shine.position.set(0, 1.8, 0);
  hung.add(shine);
  hung.visible = false;
  root.add(hung);
  return hung;
}

function buildNamePlaque(root, { timber, plaque }) {
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.1, 6), timber);
  post.position.y = 0.55;
  post.rotation.z = 0.12;
  const tablet = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.32, 0.06), plaque);
  tablet.position.set(0.04, 1.02, 0.08);
  tablet.rotation.z = 0.12;
  const gleam = new THREE.PointLight(0xffd58a, 0.55, 3.2, 2);
  gleam.position.set(0, 1.2, 0.4);
  root.add(post, tablet, gleam);
}

// Edda: a hooded villager holding a lantern, simple and readable at
// distance; the lantern makes her findable in the forest's green dusk.
function buildMourner(root) {
  const cloak = material(0x5b4a35);
  const shawl = material(0x7a2f26);
  const skin = material(0xd8b48f);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.48, 1.35, 12), cloak);
  body.position.y = 0.68;
  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), shawl);
  shoulders.scale.set(1.15, 0.55, 0.85);
  shoulders.position.y = 1.36;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 12), skin);
  head.position.set(0, 1.62, 0.03);
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), shawl);
  hood.position.set(0, 1.66, -0.02);
  hood.rotation.x = -0.35;
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.55, 8), cloak);
  arm.position.set(0.3, 1.12, 0.12);
  arm.rotation.z = 0.5;
  const frame = material(0x2c2118, { metalness: 0.4, roughness: 0.6 });
  const lantern = new THREE.Group();
  const flame = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.1), material(0xffc970, { emissive: 0xff9a2e, emissiveIntensity: 0.75 }));
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.08, 4), frame);
  cap.position.y = 0.11;
  cap.rotation.y = Math.PI / 4;
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.03, 0.15), frame);
  base.position.y = -0.085;
  lantern.add(flame, cap, base);
  lantern.position.set(0.45, 0.82, 0.18);
  const glow = new THREE.PointLight(0xffb45a, 0.9, 4.5, 2);
  glow.position.set(0.45, 0.9, 0.3);
  root.add(body, shoulders, head, hood, arm, lantern, glow);
}

export { settlementHouseBlocks, settlementHouseFacing };