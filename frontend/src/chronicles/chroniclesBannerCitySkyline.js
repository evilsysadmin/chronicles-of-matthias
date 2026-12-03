import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { chroniclesPixelTexture } from './chroniclesPixelTextures.js';

// Secondary fortification silhouettes behind the existing north watchtower.
// This is scenery beyond the authored map, not a new gate or a playable city.
export function createBannerCitySkyline({ grid, center, coarsePointer = false }) {
  if (grid.length !== 15 || grid[0]?.length !== 21 || grid[1]?.[10] !== '.') return null;
  const parts = [];
  // Share the distant woodland's cool mist pigment. A restrained vertical
  // gradient blends the wall base into the forest while retaining readable
  // roof silhouettes and arrow slits above it. This is baked albedo tint,
  // not a second fog layer, light or shader.
  const mist = new THREE.Color('#d8e1e0');
  const tint = new THREE.Color();
  const add = (geometry, x, y, z, hex, yaw = 0) => {
    geometry.rotateY(yaw);
    geometry.translate(x, y, z);
    const color = new THREE.Color(hex);
    const rgb = [];
    const positions = geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      const haze = 0.18 - 0.10 * THREE.MathUtils.smoothstep(positions.getY(i), 0, 12);
      tint.copy(color).lerp(mist, haze);
      rgb.push(tint.r, tint.g, tint.b);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
    parts.push(geometry);
  };
  // BoxGeometry's default UVs stretch one atlas across every face, from
  // tiny merlons to the entire curtain wall. Project in shared skyline
  // coordinates so adjacent masonry has the same physical course height.
  // The 10-course atlas repeats every 4 world units (0.4 per course).
  const box = (w, h, d, x, y, z, hex) => {
    const geometry = new THREE.BoxGeometry(w, h, d);
    const pos = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i) + x;
      const py = pos.getY(i) + y;
      const pz = pos.getZ(i) + z;
      if (Math.abs(normal.getY(i)) > 0.5) uv.setXY(i, px / 4, -pz / 4);
      else if (Math.abs(normal.getX(i)) > 0.5) uv.setXY(i, pz / 4, py / 4);
      else uv.setXY(i, px / 4, py / 4);
    }
    add(geometry, x, y, z, hex);
  };
  // The central cylindrical landmark remains the tallest and closest
  // structure. The lateral silhouettes stay visibly subordinate.
  box(18.4, 8.2, 1.1, 0, 3.9, 0.30, '#9c9e94');
  const merlons = coarsePointer ? 9 : 13;
  for (let i = 0; i < merlons; i++) {
    const x = -8.7 + i * 17.4 / (merlons - 1);
    box(coarsePointer ? 0.90 : 0.70, 0.68, 1.1, x, 8.34, 0.30, '#c2c0b0');
  }
  for (const [x, height, roofHeight, roofWidth, roofDepth] of [
    [-7.4, 11.6, 3.0, 3.58, 3.16], [7.9, 12.4, 2.6, 3.48, 3.06],
  ]) {
    box(3.1, height + 0.25, 2.7, x, height / 2 - 0.125, 0, '#b3b1a2');
    box(3.34, 0.34, 2.94, x, height - 0.17, 0, '#c6c2b0');
    // Fit each pyramidal roof to the rectangular cornice rather than
    // overhanging its short axis disproportionately. Keep the two distinct
    // profiles and the existing four-sided geometry budget.
    const roof = new THREE.ConeGeometry(Math.SQRT1_2, roofHeight, 4);
    roof.rotateY(Math.PI / 4);
    roof.scale(roofWidth, 1, roofDepth);
    add(roof, x, height + roofHeight / 2, 0, '#626e73');
    // Two dark road-facing slits give the distant silhouettes a scale cue.
    for (const y of [height - 2.1, height - 4.5]) {
      box(0.27, 0.94, 0.055, x, y, 1.37, '#515b60');
    }
  }
  // Shallow masonry piers break the long curtain wall into readable bays.
  // They are part of the same off-grid mesh and share the wall's UV scale.
  // Stop below the battlements and inside the existing skyline envelope.
  for (const x of [-4.8, -2.4, 2.4, 4.8]) {
    box(0.64, 6.7, 0.60, x, 3.15, 0.88, '#b0aa99');
  }
  // Continuous dressed-stone coping ties the curtain wall to its merlons.
  // Slight overlap seats the battlements without coplanar faces at y=8.
  box(18.52, 0.26, 1.36, 0, 7.96, 0.30, '#bdb8a8');
  // Dark slit silhouettes between the masonry piers suggest a defensive
  // gallery below the coping, without introducing real openings/colliders.
  for (const x of [-3.6, -1.2, 1.2, 3.6]) {
    box(0.20, 0.78, 0.045, x, 7.05, 0.86, '#515b60');
  }
  // A shallow dressed-stone stringcourse separates the defensive upper
  // storeys from the curtain-wall level. Keep both bands on the existing
  // tower shafts, above the merlons and below the upper arrow slits.
  for (const [x, y] of [[-7.4, 8.86], [7.9, 8.86]]) {
    box(3.24, 0.18, 2.84, x, y, 0, '#c6c2b0');
  }
  const geometry = mergeGeometries(parts);
  parts.forEach(part => part.dispose());
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, map: chroniclesPixelTexture('bannerlimestone'),
    roughness: 0.96, flatShading: true,
  }));
  mesh.name = 'chronicles-banner-swordhaven-skyline';
  mesh.position.set((10 - center.x) * 4, 0, (-3 - center.y) * 4);
  // Keep the distant composition cheap: no shadow pass or collision.
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}
