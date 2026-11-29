import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { chroniclesPixelTexture } from './chroniclesPixelTextures.js';

// Secondary fortification silhouettes behind the existing north watchtower.
// This is scenery beyond the authored map, not a new gate or a playable city.
export function createBannerCitySkyline({ grid, center, coarsePointer = false }) {
  if (grid.length !== 15 || grid[0]?.length !== 21 || grid[1]?.[10] !== '.') return null;
  const parts = [];
  const add = (geometry, x, y, z, hex, yaw = 0) => {
    geometry.rotateY(yaw);
    geometry.translate(x, y, z);
    const color = new THREE.Color(hex);
    const rgb = [];
    for (let i = 0; i < geometry.getAttribute('position').count; i++) rgb.push(color.r, color.g, color.b);
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
    parts.push(geometry);
  };
  const box = (w, h, d, x, y, z, hex) =>
    add(new THREE.BoxGeometry(w, h, d), x, y, z, hex);
  // The central cylindrical landmark remains the tallest and closest
  // structure. The lateral silhouettes stay visibly subordinate.
  box(18.4, 8.2, 1.1, 0, 3.9, 0.30, '#9c9e94');
  const merlons = coarsePointer ? 9 : 13;
  for (let i = 0; i < merlons; i++) {
    const x = -8.7 + i * 17.4 / (merlons - 1);
    box(coarsePointer ? 0.90 : 0.70, 0.68, 1.1, x, 8.34, 0.30, '#c2c0b0');
  }
  for (const [x, height, roofHeight] of [[-7.4, 11.6, 3.0], [7.9, 12.4, 2.6]]) {
    box(3.1, height + 0.25, 2.7, x, height / 2 - 0.125, 0, '#b3b1a2');
    box(3.34, 0.34, 2.94, x, height - 0.17, 0, '#c6c2b0');
    add(new THREE.ConeGeometry(2.45, roofHeight, 4), x, height + roofHeight / 2,
      0, '#626e73', Math.PI / 4);
    // Two dark road-facing slits give the distant silhouettes a scale cue.
    for (const y of [height - 2.1, height - 4.5]) {
      box(0.27, 0.94, 0.055, x, y, 1.37, '#515b60');
    }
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
