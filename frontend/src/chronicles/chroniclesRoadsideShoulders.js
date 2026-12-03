import * as THREE from 'three';

const CELL = 4;
const DIRECTIONS = Object.freeze([
  { dx: 0, dy: 1, yaw: 0 },
  { dx: 1, dy: 0, yaw: Math.PI / 2 },
  { dx: 0, dy: -1, yaw: Math.PI },
  { dx: -1, dy: 0, yaw: -Math.PI / 2 },
]);

// Sample the same centreline at the 4m tile boundaries, then interpolate
// linearly within a tile. This guarantees that the road's existing corner
// vertices and the more finely tessellated shoulder agree exactly.
export function chroniclesBannerRoadBend(along, phase = 0) {
  const knot = s => 0.24 * Math.sin((s - 2) * 0.19 + phase)
    * THREE.MathUtils.smoothstep(Math.abs(s), 2, 10);
  const left = Math.floor((along + 2) / CELL) * CELL - 2;
  return THREE.MathUtils.lerp(knot(left), knot(left + CELL), (along - left) / CELL);
}

// Vary the track's transverse scale at the same knots as the bend.
// The crossing stays at full width. Long, correlated stretches avoid
// a sawtooth outline and preserve the cart ruts' alignment with the verge.
export function chroniclesBannerRoadWidthScale(along, phase = 0) {
  const knot = s => 1 + 0.12 * Math.cos(s * 0.145 + phase + 0.7)
    * THREE.MathUtils.smoothstep(Math.abs(s), 2, 10);
  const left = Math.floor((along + 2) / CELL) * CELL - 2;
  return THREE.MathUtils.lerp(knot(left), knot(left + CELL), (along - left) / CELL);
}

// Shared GPU deformation for both existing instanced batches. Keep the
// CPU matrices, terrain, road UVs and collision grid unchanged. Instance
// bases are orthogonal (yaw + scale), so project the world-space delta
// back into local coordinates before Three applies the instance matrix.
export function applyBannerRoadBend(material) {
  const previous = material.onBeforeCompile.bind(material);
  const cache = material.customProgramCacheKey();
  material.onBeforeCompile = shader => {
    previous(shader);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      float chroniclesBendKnot(float s, float phase) {
        return 0.24 * sin((s - 2.0) * 0.19 + phase) * smoothstep(2.0, 10.0, abs(s));
      }
      float chroniclesWidthKnot(float s, float phase) {
        return 1.0 + 0.12 * cos(s * 0.145 + phase + 0.7) * smoothstep(2.0, 10.0, abs(s));
      }
      float chroniclesWidthScale(float along, float phase) {
        float left = floor((along + 2.0) / 4.0) * 4.0 - 2.0;
        return mix(chroniclesWidthKnot(left, phase), chroniclesWidthKnot(left + 4.0, phase),
          (along - left) / 4.0);
      }
      float chroniclesBend(float along, float phase) {
        float left = floor((along + 2.0) / 4.0) * 4.0 - 2.0;
        return mix(chroniclesBendKnot(left, phase), chroniclesBendKnot(left + 4.0, phase),
          (along - left) / 4.0);
      }`).replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 chroniclesBendWorld = (instanceMatrix * vec4(position, 1.0)).xyz;
        vec3 chroniclesBendDelta = vec3(0.0);
        if (abs(chroniclesBendWorld.z) > abs(chroniclesBendWorld.x)) {
          chroniclesBendDelta.x = chroniclesBend(chroniclesBendWorld.z, 0.0)
            + chroniclesBendWorld.x * (chroniclesWidthScale(chroniclesBendWorld.z, 0.0) - 1.0);
        } else {
          chroniclesBendDelta.z = chroniclesBend(chroniclesBendWorld.x, 1.4)
            + chroniclesBendWorld.z * (chroniclesWidthScale(chroniclesBendWorld.x, 1.4) - 1.0);
        }
        vec3 bx = instanceMatrix[0].xyz;
        vec3 bz = instanceMatrix[2].xyz;
        transformed.x += dot(chroniclesBendDelta, bx) / dot(bx, bx);
        transformed.z += dot(chroniclesBendDelta, bz) / dot(bz, bz);
      #endif`);
  };
  material.customProgramCacheKey = () => cache + ':chronicles-c3-bend-width-v102';
}

// Three's CPU bounds do not include the shader's lateral bend and width
// variation. Expand once after all instance transforms have been installed.
// Each vertex moves on only one horizontal axis, by at most .24 + .12 *
// its transverse coordinate. Use per-instance AABBs for a conservative
// bound without disabling frustum culling or changing collision geometry.
export function padBannerRoadBendBounds(mesh) {
  mesh.geometry.computeBoundingBox();
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  const matrix = new THREE.Matrix4();
  const bounds = new THREE.Box3();
  let transverse = 0;
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix);
    bounds.copy(mesh.geometry.boundingBox).applyMatrix4(matrix);
    transverse = Math.max(transverse, Math.min(
      Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x)),
      Math.max(Math.abs(bounds.min.z), Math.abs(bounds.max.z)),
    ));
  }
  const pad = 0.24 + 0.12 * transverse + 1e-5;
  mesh.boundingBox.expandByVector(new THREE.Vector3(pad, 0, pad));
  mesh.boundingSphere.radius += pad;
  return pad;
}

function hash(x, y, salt = 0) {
  let n = Math.imul(x + 374761393 + salt * 668265263, 0x27d4eb2d)
    ^ Math.imul(y + 668265263, 0x165667b1);
  n ^= n >>> 15;
  n = Math.imul(n, 0x85ebca6b);
  return ((n ^ (n >>> 13)) >>> 0) / 0xffffffff;
}

/**
 * One single-pass, instanced meadow-to-earth transition for the exposed edges of
 * Banner Road's 2.64m-wide visual cart track. Low groundcover, loam, blades,
 * and irregular flat moss tongues break its ruler-straight edge without
 * changing the underlying 4m walkable grid or adding draw calls.
 *
 * Local +Z faces outwards into grass; negative Z faces across the dirt.
 * The top-surface fringe now overlaps at most 0.12m of the track:
 * thinner, dusty soil-and-moss edges instead of sharp bright-green teeth.
 * Nothing here is a
 * collider, movement rule, animated object or separate material.
 */
export function chroniclesRoadsideShoulderGeometry({ coarsePointer = false } = {}) {
  const positions = [];
  const colors = [];
  const grass = ['#637e44', '#78884e', '#50693b', '#829461'];
  const soil = ['#857754', '#706747'];
  const palette = [...grass, ...soil].map(hex => new THREE.Color(hex));
  const aprons = ['#858168', '#7b805c', '#837b5e', '#7c8060']
    .map(hex => new THREE.Color(hex));
  const tread = ['#8b7753', '#806d49', '#8a7859', '#867451']
    .map(hex => new THREE.Color(hex));
  const add = (a, b, c, shade, shadeB = shade, shadeC = shade, alpha = [1, 1, 1]) => {
    positions.push(...a, ...b, ...c);
    [shade, shadeB, shadeC].forEach((tint, i) => {
      colors.push(tint.r, tint.g, tint.b, alpha[i]);
    });
  };

  // Eight distinct irregular edges fit within the original desktop 100
  // vertex budget; touch retains four. Cover most of the 4m-long tile
  // while leaving tiny natural gaps and avoiding overlapping seams.
  const patches = coarsePointer ? 4 : 8;
  const span = 3.68;
  for (let i = 0; i < patches; i += 1) {
    // Keep both end patches anchored to avoid exposing tile seams.
    // Interior clumps grow at uneven intervals and widths instead of
    // forming a perfectly spaced row; the same mesh and LOD budgets apply.
    const spacing = span / patches;
    const endPatch = i === 0 || i === patches - 1;
    const offset = endPatch ? 0 : (hash(i, 31, 631) - 0.5) * spacing * 0.18;
    const x = ((i + 0.5) / patches - 0.5) * span + offset;
    const width = spacing * (endPatch
      ? 0.38 + hash(i, 11, 601) * 0.06
      : 0.32 + hash(i, 11, 601) * 0.08);
    // Longer groundcover tongues bridge the newly exposed verge back to
    // the grass; still low, static, deterministic and non-colliding.
    const depth = 0.30 + hash(i, 13, 603) * 0.36;
    const lean = (hash(i, 17, 605) - 0.5) * width * 0.9;
    const a = [x - width, 0, 0.012];
    const b = [x + width, 0, 0.012];
    const c = [x + width * 0.55 + lean, 0, depth];
    const d = [x - width * 0.70 + lean, 0, depth * 0.76];
    // Interleave earthy and grassy patches. A stride of three over six
    // pigments previously selected only two; both LODs now show variety.
    const shade = palette[[0, 4, 2, 1, 5, 3][i % 6]];
    // Wind both triangles upward for reliable overhead lighting.
    // Blend the existing quad from dusty, compacted soil at the track
    // to muted grass at the outer edge. Shared vertices keep identical
    // colours, so the two triangles no longer read as separate patches.
    const loam = palette[grass.length + (i % soil.length)];
    const inner = shade.clone().lerp(loam, 0.68);
    const outer = shade.clone().lerp(loam, 0.12);
    // Feather the outer edge into the actual terrain atlas; identical
    // shared vertex alpha avoids a visible diagonal across the quad.
    // Vary opacity as well as silhouette, so identical-strength patches
    // do not stamp a repeated fringe. Keep the two shared edge vertices
    // identical, and preserve the original maximum contact opacity.
    const cover = 0.5 + 0.5 * Math.sin(i * 1.73 + 0.8);
    const contactAlpha = 0.69 + 0.16 * cover;
    const fringeAlpha = 0.58 + 0.20 * cover;
    add(a, c, b, inner, outer, inner, [contactAlpha, 0, contactAlpha]);
    add(a, d, c, inner, outer, outer, [contactAlpha, 0, 0]);

    // The old groundcover stopped below the raised road top, leaving an
    // almost perfectly straight dirt outline. Lay short, narrow tongues
    // just over the raised road top (~8mm clearance), in weathered earthy
    // shades rather than vivid grass-green triangular wedges. The entire
    // dirt tread remains clear and polygons/draw calls do not change.
    const intrusion = 0.045 + hash(i, 23, 611) * 0.075;
    const tipX = x + (hash(i, 29, 613) - 0.5) * width * 0.50;
    // The overlaid tongue should read as soil worn into the tread, not
    // a contrasting painted triangle. Blend its existing apron pigment
    // toward the same local tread tint used at the transparent tip.
    const fringe = aprons[(i * 5 + 1) % aprons.length].clone()
      .lerp(tread[i % tread.length], 0.40);
    add([x - width * 0.64, 0.085, 0.08],
      [x + width * 0.58, 0.085, 0.055],
      [tipX, 0.085, -intrusion], fringe, fringe, tread[i % tread.length],
      [fringeAlpha, fringeAlpha, 0]);

    if (i % 2 === 0) {
      // A second much smaller sliver breaks up each earthy margin.
      const moss = aprons[(i + 1) % aprons.length].clone()
        .lerp(tread[i % tread.length], 0.35);
      // Keep isolated moss flecks subordinate to the larger verge.
      // Reuse the local coverage field, fading their two outer vertices.
      const mossCoverage = 0.72 + 0.28 * cover;
      // Preserve the existing fleck at its roadward corner, give the
      // denser contact vertex a touch of green and fade the other tip
      // toward the adjacent tread. No additional vertices or texture.
      const mossContact = moss.clone().lerp(shade, 0.18);
      const mossTip = moss.clone().lerp(tread[i % tread.length], 0.35);
      add([x - width * 0.40, 0.087, -0.038],
        [x + width * 0.26, 0.087, 0.004],
        [x - width * 0.13, 0.087, -0.006], moss, mossContact, mossTip,
        [0.45 * mossCoverage, 0.65 * mossCoverage, 0.45 * mossCoverage]);
    }
    if (i % 2 === 1) {
      // Low upright leaf tips interrupt the ruler-straight grass silhouette.
      const leaf = palette[(i + 2) % grass.length];
      // Broader leaves and slender grass tips share the same triangle.
      // Alternate their rake so the silhouette is not a row of cloned spikes.
      const halfWidth = i % 4 === 1 ? 0.045 : 0.018;
      const rake = i % 4 === 1 ? -0.058 : 0.072;
      // Narrower blades and a darker grounded base soften the original
      // pennant-like triangles. Preserve the solid tips, height, rake
      // and the exact existing one-triangle budget.
      const root = leaf.clone().lerp(loam, 0.25).multiplyScalar(0.78);
      const tip = leaf.clone().lerp(new THREE.Color('#aab982'), 0.22);
      add([x - halfWidth, 0.005, depth * 0.62],
        [x + halfWidth, 0.005, depth * 0.62],
        [x + lean * 0.5 + rake, 0.16 + hash(i, 19, 607) * 0.075, depth * 0.82],
        root, root, tip);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

// Long, continuous dry/fresh patches instead of independently chosen
// per-tile tints. Sample the actual shoulder position so both sides of
// the crossing and neighboring tiles share a coherent verge habitat.
export function chroniclesBannerVergeHabitat(x, z) {
  return 0.5 + 0.29 * Math.sin(x * 0.105 + z * 0.12)
    + 0.16 * Math.cos(x * 0.18 - z * 0.075 + 1.2);
}

/**
 * One InstancedMesh for every genuine outer road edge, never along a seam
 * between two paving cells or outside the authored map. Decor is visual only:
 * no new blocked cells, ray targets, physics, movement rules or frame work.
 */
export function createBannerRoadShoulders({
  grid = [], roadCells = [], center = { x: 0, y: 0 }, coarsePointer = false,
} = {}) {
  const roads = new Set(roadCells
    .filter(({ x, y }) => grid[y]?.[x] === '.')
    .map(({ x, y }) => x + ',' + y));
  const edges = [];
  for (const key of roads) {
    const [x, y] = key.split(',').map(Number);
    for (const direction of DIRECTIONS) {
      const nx = x + direction.dx;
      const ny = y + direction.dy;
      if (grid[ny]?.[nx] === undefined || roads.has(nx + ',' + ny)) continue;
      edges.push({ x, y, ...direction });
    }
  }
  if (!edges.length) return null;

  const geometry = chroniclesRoadsideShoulderGeometry({ coarsePointer });
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, side: THREE.DoubleSide,
    transparent: true, forceSinglePass: true, depthWrite: false,
    roughness: 1, metalness: 0,
  });
  applyBannerRoadBend(mat);
  const mesh = new THREE.InstancedMesh(geometry, mat, edges.length);
  mesh.name = 'chronicles-banner-road-shoulders';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const freshTint = new THREE.Color('#dce9d3');
  const dryTint = new THREE.Color('#f3e5cb');
  const tint = new THREE.Color();
  edges.forEach(({ x, y, dx, dy, yaw }, i) => {
    // Straight road instances are 2.64m across and 4m long. Side
    // shoulders start 2cm outside the narrow edge, but terminal shoulders
    // belong at the full longitudinal end, not 68cm inside the tread.
    // A rare exposed crossing edge also uses the full 4m footprint.
    const northSouth = x === center.x && y !== center.y;
    const eastWest = y === center.y && x !== center.x;
    const terminal = (northSouth && dy !== 0) || (eastWest && dx !== 0);
    const side = (northSouth && dx !== 0) || (eastWest && dy !== 0);
    const edge = CELL * (side ? 0.33 : 0.5) + 0.02;
    dummy.position.set((x - center.x) * CELL + dx * edge, -0.052,
      (y - center.y) * CELL + dy * edge);
    dummy.rotation.set(0, yaw, 0);
    // Fit the same shoulder batch to the actual transverse width at an
    // end. Fresh habitats also grow deeper verges than dry stretches,
    // with a small deterministic local variation inside the old bounds.
    const habitat = chroniclesBannerVergeHabitat(dummy.position.x, dummy.position.z);
    const depth = 0.80 + 0.34 * (0.75 * (1 - habitat)
      + 0.25 * hash(x + dx, y + dy, 623));
    dummy.scale.set((terminal ? 0.66 : 1) * (0.92 + hash(x, y, 619) * 0.12), 1, depth);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    tint.copy(freshTint).lerp(dryTint, habitat);
    mesh.setColorAt(i, tint);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  padBannerRoadBendBounds(mesh);
  return mesh;
}
