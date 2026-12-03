import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyChroniclesBannerWind } from './chroniclesBannerWind.js';
import { buildTerraScenery } from './chroniclesTerraScenery.js';
import { chroniclesMapById } from './chroniclesMapCatalog.js';

describe('Banner Road bounded meadow wind', () => {
  it('updates only shader uniforms on render, pins roots and honors reduced motion', () => {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial(), 1);
    mesh.setMatrixAt(0, new THREE.Matrix4());
    const matrices = [...mesh.instanceMatrix.array];
    let time = 1000;
    const reducedMotion = { matches: false };
    expect(applyChroniclesBannerWind(mesh, { now: () => time, reducedMotion })).toBe(true);
    const bounds = mesh.boundingSphere.radius;
    const compile = mesh.material.onBeforeCompile;
    const render = mesh.onBeforeRender;
    const key = mesh.material.customProgramCacheKey();
    expect(applyChroniclesBannerWind(mesh, { now: () => 99999 })).toBe(false);
    expect(mesh.boundingSphere.radius).toBe(bounds);
    expect(mesh.material.onBeforeCompile).toBe(compile);
    expect(mesh.onBeforeRender).toBe(render);
    expect(mesh.material.customProgramCacheKey()).toBe(key);
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader };
    mesh.material.onBeforeCompile(shader);
    expect(shader.vertexShader.match(/uniform float chroniclesWindPhase;/g)).toHaveLength(1);
    expect(shader.vertexShader.match(/uniform float chroniclesWindStrength;/g)).toHaveLength(1);
    expect(shader.vertexShader).toContain('smoothstep(0.025, 0.33, position.y)');
    expect(shader.vertexShader).toContain('float gustEnvelope = 0.78 + 0.22 * sin(chroniclesWindPhase + windRoot.x * 0.07 - windRoot.z * 0.06)');
    expect(shader.vertexShader).toContain('gustEnvelope * tip * tip * chroniclesWindStrength');
    expect(shader.vertexShader).toContain('vec3(0.085, 0.0, 0.040)');
    // The existing conservative sphere padding remains sufficient at peak gust.
    expect(Math.hypot(0.085, 0.040)).toBeLessThan(0.10);
    mesh.onBeforeRender();
    expect(shader.uniforms.chroniclesWindPhase.value).toBeCloseTo(1.7);
    expect(shader.uniforms.chroniclesWindStrength.value).toBe(1);
    time += 1000;
    mesh.onBeforeRender();
    expect(shader.uniforms.chroniclesWindPhase.value).toBeCloseTo(3.4);
    reducedMotion.matches = true;
    mesh.onBeforeRender();
    expect(shader.uniforms.chroniclesWindStrength.value).toBe(0);
    expect([...mesh.instanceMatrix.array]).toEqual(matrices);
    expect(mesh.material.customProgramCacheKey()).toContain('chronicles-banner-wind-v1');
    mesh.geometry.dispose();
    mesh.material.dispose();
  });

  it.each([true, false])('affects only existing non-shadowing C3 vegetation batches (coarse=%s)', coarsePointer => {
    const map = chroniclesMapById('banner-road-first-book');
    const args = { mapId: map.id, biome: map.biome, grid: map.grid,
      center: { x: 10, y: 7 }, coarsePointer };
    const scene = buildTerraScenery(args);
    const other = buildTerraScenery({ ...args, mapId: 'terra-c4' });
    const tuft = scene.getObjectByName('chronicles-terra-tuft');
    expect(tuft.count).toBeGreaterThan(0);
    expect(tuft.material.customProgramCacheKey()).toContain('chronicles-banner-wind-v1');
    expect(other.getObjectByName(tuft.name).material.customProgramCacheKey())
      .not.toContain('chronicles-banner-wind-v1');
    for (const mesh of scene.children.filter(node => node.isInstancedMesh)) {
      if (mesh.material.customProgramCacheKey().includes('chronicles-banner-wind-v1')) {
        expect(['tuft', 'meadowSedge', 'forestHerb', 'flower']
          .map(part => 'chronicles-terra-' + part)).toContain(mesh.name);
        expect(mesh.castShadow).toBe(false);
      }
    }
  });
});
