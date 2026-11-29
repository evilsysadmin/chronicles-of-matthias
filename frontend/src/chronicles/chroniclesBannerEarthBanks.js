import * as THREE from 'three';

// Two low, continuous banks beneath the actual blocked woodland gateway.
// No traversable ground is modified. Share the terrain material and its
// world-aligned texture coordinates rather than introducing a new atlas.
export function createBannerEarthBanks({ grid, center, terrain, coarsePointer = false }) {
  if (grid.length !== 15 || grid[0]?.length !== 21 || grid[4]?.[10] !== '.') return null;
  const runs = [[8, 9, 0.68], [11, 13, 0.91]];
  if (!runs.every(([start, end]) => {
    for (let x = start; x <= end; x++) if (grid[4]?.[x] !== '#') return false;
    return true;
  })) return null;
  const positions = [], colors = [], uv = [], indices = [];
  const width = terrain.geometry.parameters.width;
  const depth = terrain.geometry.parameters.depth;
  const surface = terrain.position.y + terrain.geometry.parameters.height / 2;
  const smooth = THREE.MathUtils.smoothstep;
  for (const [start, end, height] of runs) {
    const nx = (end - start + 1) * (coarsePointer ? 3 : 5);
    const nz = coarsePointer ? 4 : 6;
    const offset = positions.length / 3;
    for (let j = 0; j <= nz; j++) {
      const v = j / nz;
      for (let i = 0; i <= nx; i++) {
        const u = i / nx;
        const x = (start - center.x) * 4 - 1.92 + u * ((end - start) * 4 + 3.84);
        const z = (4 - center.y) * 4 - 1.88 + v * 3.76;
        const envelope = Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
        const contour = 0.82 + 0.18 * Math.cos(u * Math.PI * 3 + 0.5);
        const rise = height * envelope ** 1.4 * contour;
        // Bury the rim by 2cm to join the existing flat surface without
        // a coplanar overlap. Ground pigmentation is strongest near roots.
        positions.push(x, surface - 0.02 + rise, z);
        // Fade to the terrain's neutral tint at the buried perimeter.
        // Darken the lower root slope, then recover light towards the crest.
        const shade = 0.24 * smooth(rise, 0.02, 0.24)
          * (1 - 0.62 * smooth(rise, 0.24, 0.70));
        colors.push(1 - shade, 1 - shade * 0.8, 1 - shade * 0.65);
        uv.push(x / width + 0.5, 0.5 - z / depth);
        if (i < nx && j < nz) {
          const k = offset + j * (nx + 1) + i;
          indices.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, terrain.material);
  mesh.name = 'chronicles-banner-earth-banks';
  mesh.receiveShadow = true;
  return mesh;
}
