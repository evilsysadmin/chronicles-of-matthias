import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { chroniclesMapById } from './chroniclesMapCatalog.js';
import { buildChroniclesCampaignExterior } from './chroniclesCampaignExterior3D.js';
import { chroniclesBannerMeadowUvOffset } from './chroniclesBannerMeadowSurface.js';

describe('Banner Road continuous meadow surface', () => {
  it('breaks repeated atlas phases with bounded smooth offsets', () => {
    const offset = chroniclesBannerMeadowUvOffset;
    const repeatDistance = 108 / 7;
    let distinct = 0, localVariation = 0;
    for (let x = -54; x <= 54; x += 2) {
      for (let z = -42; z <= 42; z += 2) {
        const a = offset(x, z), b = offset(x + repeatDistance, z);
        expect(Math.abs(a[0])).toBeLessThanOrEqual(0.260001);
        expect(Math.abs(a[1])).toBeLessThanOrEqual(0.250001);
        expect(Math.hypot(...a.map((v, i) => v - offset(x + 0.001, z)[i]))).toBeLessThan(0.001);
        if (Math.hypot(...a.map((v, i) => v - b[i])) > 0.10) distinct++;
        const delta = Math.hypot(...a.map((v, i) => v - offset(x + 2, z)[i]));
        if (delta > 0.075) localVariation++;
        expect(delta).toBeLessThan(0.16);
      }
    }
    expect(distinct).toBeGreaterThan(2000);
    // Previous secondary waves produced 664 locally varied samples.
    expect(localVariation).toBeGreaterThan(1000);
  });

  it.each([true, false])('warps only the existing C3 terrain atlas (coarse=%s)', coarsePointer => {
    const map = chroniclesMapById('banner-road-first-book');
    const plan = { mapId: map.id, biome: map.biome, regionKind: map.regionKind,
      grid: map.grid, center: { x: 10, y: 7 }, width: 21, height: 15, content: [] };
    const scene = new THREE.Scene();
    buildChroniclesCampaignExterior(scene, { scenePlan: plan, coarsePointer });
    const ground = scene.getObjectByName('chronicles-campaign-terrain');
    const road = scene.getObjectByName('chronicles-campaign-road');
    const shader = { vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    ground.material.onBeforeCompile(shader);
    expect(shader.vertexShader).toContain('(modelMatrix * vec4(position, 1.0)).xz');
    expect(shader.fragmentShader).toContain('texture2D( map, vMapUv + bannerMeadowUvOffset(vBannerMeadowWorld) )');
    expect(shader.fragmentShader.match(/texture2D\( map,/g)).toHaveLength(1);
    expect(shader.fragmentShader).toContain('p.x * 0.53 + p.y * 0.27');
    expect(shader.fragmentShader).toContain('p.y * 0.47 - p.x * 0.29');
    expect(ground.material.customProgramCacheKey()).toContain('chronicles-banner-meadow-warp-v2');
    expect(road.material.customProgramCacheKey()).not.toContain('chronicles-banner-meadow-warp-v2');
    const other = new THREE.Scene();
    buildChroniclesCampaignExterior(other, { scenePlan: { ...plan, mapId: 'terra-c4' }, coarsePointer });
    expect(other.getObjectByName(ground.name).material.customProgramCacheKey())
      .not.toContain('chronicles-banner-meadow-warp-v2');
  });
});
