import * as THREE from 'three';

// Warp the existing meadow atlas in continuous world space. Long, crossed
// waves disturb the repeated islands without a second texture sample,
// new atlas, extra mesh or discontinuity between terrain and earth banks.
// Shorter crossed secondary waves break up nearby atlas patches while
// retaining the original long-wave component and displacement bounds.
export function chroniclesBannerMeadowUvOffset(x, z) {
  return [
    0.19 * Math.sin(z * 0.24 + 0.55 * Math.sin(x * 0.11))
      + 0.07 * Math.sin(x * 0.53 + z * 0.27),
    0.17 * Math.sin(x * 0.21 - 0.48 * Math.sin(z * 0.13))
      + 0.08 * Math.cos(z * 0.47 - x * 0.29),
  ];
}

export function applyBannerMeadowSurface(material) {
  const previous = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = shader => {
    previous(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBannerMeadowWorld;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vBannerMeadowWorld = (modelMatrix * vec4(position, 1.0)).xz;`);
    const sample = THREE.ShaderChunk.map_fragment.replace(
      'texture2D( map, vMapUv )', 'texture2D( map, vMapUv + bannerMeadowUvOffset(vBannerMeadowWorld) )');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vBannerMeadowWorld;
        vec2 bannerMeadowUvOffset(vec2 p) {
          return vec2(
            0.19 * sin(p.y * 0.24 + 0.55 * sin(p.x * 0.11))
              + 0.07 * sin(p.x * 0.53 + p.y * 0.27),
            0.17 * sin(p.x * 0.21 - 0.48 * sin(p.y * 0.13))
              + 0.08 * cos(p.y * 0.47 - p.x * 0.29));
        }`)
      .replace('#include <map_fragment>', sample);
  };
  material.customProgramCacheKey = () => key + ':chronicles-banner-meadow-warp-v2';
  material.needsUpdate = true;
}
