import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createChroniclesSkyCloudPanorama } from './chroniclesSkyCloudPanorama.js';
import { buildChroniclesCampaignExterior } from './chroniclesCampaignExterior3D.js';
import bannerRoad from './maps/banner-road-first-book.json';
import { addSwordhavenClouds, createSwordhavenSkyDome } from './chroniclesSwordhaven3D.js';
import { createChroniclesExteriorDaylight, chroniclesExteriorDaylightProfile } from './chroniclesExteriorDaylight.js';
import { chroniclesRegionalWeather, chroniclesRegionalWeatherTransition } from './chroniclesRegionalWeather.js';

describe('Seamless Terra cloud panorama', () => {
  it.each([
    [false, 512, 192],
    [true, 256, 96],
  ])('spans all headings with one low-cost tiled sky layer (coarse=%s)', (coarse, width, height) => {
    const cloud = createChroniclesSkyCloudPanorama(coarse);
    expect(cloud).toBeInstanceOf(THREE.Mesh);
    expect(cloud.name).toBe('chronicles-sky-cloud-panorama');
    expect(cloud.userData.chroniclesDecorativeOnly).toBe(true);
    expect(cloud.castShadow).toBe(false);
    expect(cloud.receiveShadow).toBe(false);
    expect(cloud.frustumCulled).toBe(false);
    expect(cloud.material).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect(cloud.material.transparent).toBe(true);
    expect(cloud.material.depthWrite).toBe(false);
    expect(cloud.material.fog).toBe(false);
    expect(cloud.material.map).toBeInstanceOf(THREE.DataTexture);
    const texture = cloud.material.map;
    expect(texture.wrapS).toBe(THREE.RepeatWrapping);
    expect(texture.image.width).toBe(width);
    expect(texture.image.height).toBe(height);
    const pixels = texture.image.data;
    const px = (x, y, channel) => pixels[(y * width + x) * 4 + channel];
    // Identical seam pixels, including alpha and RGB, with nonzero cloud
    // coverage across every heading even at the back of the town.
    for (let y = 0; y < height; y += 1) {
      for (let channel = 0; channel < 4; channel += 1) {
        expect(px(0, y, channel)).toBe(px(width - 1, y, channel));
      }
    }
    const bandY = Math.round(height * 0.64);
    // The old panorama had a continuous grey shelf. Each quarter-turn must
    // now contain transparent sky AND at least one recognisable cloud body.
    // These thresholds protect both the 256px touch and 512px desktop atlas.
    for (let quarter = 0; quarter < 4; quarter += 1) {
      const from = Math.floor(quarter * width / 4);
      const to = Math.floor((quarter + 1) * width / 4);
      const alphas = Array.from({ length: to - from }, (_, x) =>
        px(from + x, bandY, 3));
      expect(alphas.filter(alpha => alpha < 16).length).toBeGreaterThan(6);
      expect(alphas.filter(alpha => alpha > 65).length).toBeGreaterThan(10);
    }
    expect(px(Math.floor(width / 2), 0, 3)).toBe(0);
    expect(px(Math.floor(width / 2), height - 1, 3)).toBe(0);
    const atmosphere = Array.from({ length: 12 }, (_, index) =>
      px(Math.floor(index * (width - 1) / 12), Math.round(height * 0.53), 3));
    expect(atmosphere.some(a => a > 0)).toBe(true);
    expect(new Set(Array.from({ length: 12 }, (_, index) =>
      px(Math.floor(index * (width - 1) / 12), bandY, 0))).size).toBeGreaterThan(5);
    // High-altitude clouds must have separated wisps instead of stopping at
    // one ruler-straight horizon stripe. Both GPU budgets use the same shape.
    const elevatedY = Math.round(height * 0.88);
    const elevated = Array.from({ length: 12 }, (_, index) =>
      px(Math.floor(index * (width - 1) / 12), elevatedY, 3));
    expect(elevated.some(alpha => alpha >= 55)).toBe(true);
    expect(elevated.some(alpha => alpha <= 20)).toBe(true);
    expect(new Set(elevated).size).toBeGreaterThan(6);
    // Dense portions of the SAME procedural cloud need a readable shaded
    // underside and an irregular brighter crown, not a uniformly grey slab.
    // Both texture budgets must retain the contrast without more draw calls.
    const cloudTones = (minV, maxV) => {
      let total = 0;
      let count = 0;
      let darkest = 255;
      let lightest = 0;
      for (let y = Math.ceil(height * minV); y < Math.floor(height * maxV); y += 1) {
        for (let x = 0; x < width; x += 1) {
          if (px(x, y, 3) < 48) continue;
          const tone = px(x, y, 0);
          total += tone;
          count += 1;
          darkest = Math.min(darkest, tone);
          lightest = Math.max(lightest, tone);
        }
      }
      return { mean: total / count, range: lightest - darkest, count };
    };
    const underside = cloudTones(0.53, 0.66);
    const crowns = cloudTones(0.69, 0.84);
    expect(underside.count).toBeGreaterThan(width * 5);
    expect(crowns.count).toBeGreaterThan(width * 5);
    expect(crowns.mean).toBeGreaterThan(underside.mean + 24);
    expect(underside.range).toBeGreaterThan(35);
    expect(crowns.range).toBeGreaterThan(55);
    cloud.geometry.dispose();
    texture.dispose();
    cloud.material.dispose();
  });

  it.each([false, true])('sculpts only Banner Road cloud bodies with the same periodic atlas and geometry (coarse=%s)', coarse => {
    const old = createChroniclesSkyCloudPanorama(coarse);
    const shaped = createChroniclesSkyCloudPanorama(coarse, { woodland: true });
    const original = old.material.map.image, revised = shaped.material.map.image;
    const { width, height } = revised;
    expect([width, height]).toEqual([original.width, original.height]);
    expect(shaped.geometry.index.count).toBe(old.geometry.index.count);
    let brighter = 0, stronger = 0, weaker = 0, preserved = 0;
    let mistChanges = 0, transparentChanges = 0, excessAlpha = 0;
    let mistOriginal = 0, mistRevised = 0;
    let highOriginal = 0, highRevised = 0;
    for (let y = 0; y < height; y++) {
      const v = y / (height - 1);
      const left = y * width * 4, right = left + (width - 1) * 4;
      expect(revised.data.slice(left, left + 4)).toEqual(revised.data.slice(right, right + 4));
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const alpha = original.data[i + 3], next = revised.data[i + 3];
        if (v <= 0.57) {
          // Attenuate only low-altitude alpha. The old RGB pigments,
          // empty sky and wrapped seam remain exact; allow byte rounding.
          for (let channel = 0; channel < 3; channel++) {
            if (revised.data[i + channel] !== original.data[i + channel]) mistChanges++;
          }
          expect(Math.abs(next - 0.55 * alpha)).toBeLessThanOrEqual(1);
          mistOriginal += alpha;
          mistRevised += next;
          preserved++;
        }
        if (v >= 0.91) {
          expect(next).toBeLessThanOrEqual(alpha);
          highOriginal += alpha;
          highRevised += next;
        }
        if (alpha === 0 && next !== 0) transparentChanges++;
        if (next > 235) excessAlpha++;
        if (v > 0.64 && alpha >= 48 && revised.data[i] > original.data[i] + 6) brighter++;
        if (next > alpha + 4) stronger++;
        if (next < alpha - 4) weaker++;
      }
    }
    expect(mistChanges).toBe(0);
    expect(mistOriginal).toBeGreaterThan(0);
    expect(mistRevised / mistOriginal).toBeGreaterThan(0.52);
    expect(mistRevised / mistOriginal).toBeLessThan(0.58);
    expect(highOriginal).toBeGreaterThan(0);
    expect(highRevised).toBeGreaterThan(0);
    expect(highRevised).toBeLessThan(highOriginal);
    expect(transparentChanges).toBe(0);
    expect(excessAlpha).toBe(0);
    expect(preserved).toBeGreaterThan(width * height * 0.5);
    expect(brighter).toBeGreaterThan(width);
    expect(stronger).toBeGreaterThan(width);
    expect(weaker).toBeGreaterThan(width);
    const scene = new THREE.Scene();
    buildChroniclesCampaignExterior(scene, { coarsePointer: coarse, scenePlan: {
      mapId: bannerRoad.id, regionKind: bannerRoad.regionKind, biome: bannerRoad.biome,
      grid: bannerRoad.grid, center: { x: 10, y: 7 }, landscape: bannerRoad.landscape,
      scenery: [], content: [],
    } });
    const actual = scene.getObjectByName('chronicles-sky-cloud-panorama');
    // Native buffer equality avoids deep-comparing ~393k individual values.
    expect(Buffer.compare(Buffer.from(actual.material.map.image.data), Buffer.from(revised.data))).toBe(0);
    const generic = createSwordhavenSkyDome(new THREE.Vector3(0, 1, 0), coarse);
    expect(Buffer.compare(Buffer.from(generic.getObjectByName(actual.name).material.map.image.data), Buffer.from(original.data))).toBe(0);
  });

  it.each([false, true])('uses distinct C3 cumulus sprites with bounded coverage and original sprite budget (coarse=%s)', coarse => {
    const build = woodland => {
      const root = new THREE.Group();
      addSwordhavenClouds(root, coarse, { woodland });
      return root;
    };
    const original = build(false), shaped = build(true), restored = build(true);
    const sprites = group => group.children.map(child => child.getObjectByName('cloud-soft-bank'));
    const before = sprites(original), after = sprites(shaped);
    expect(after.length).toBe(coarse ? 4 : 8);
    const material = after[0].material, atlas = material.map.image;
    expect([atlas.width, atlas.height]).toEqual([256, 128]);
    expect(after.every(sprite => sprite.material === material)).toBe(true);
    for (let i = 0; i < after.length; i++) {
      expect(after[i].scale.toArray()).toEqual(before[i].scale.toArray());
      expect(after[i].parent.position.toArray()).toEqual(before[i].parent.position.toArray());
    }
    expect(Buffer.compare(Buffer.from(atlas.data), Buffer.from(sprites(restored)[0].material.map.image.data))).toBe(0);
    expect(Buffer.compare(Buffer.from(atlas.data), Buffer.from(before[0].material.map.image.data))).not.toBe(0);
    const { width, height, data } = atlas;
    let solid = 0, visible = 0, border = 0;
    let upper = 0, lower = 0, upperCount = 0, lowerCount = 0;
    const peaks = new Set();
    for (let x = 0; x < width; x++) {
      let top = -1;
      for (let y = 0; y < height; y++) {
        const i = (y * width + x) * 4, alpha = data[i + 3];
        if ((x === 0 || y === 0 || x === width - 1 || y === height - 1) && alpha) border++;
        if (alpha > 32) visible++;
        if (alpha > 170) { solid++; top = y; }
        if (alpha > 100 && y > height * 0.60) { upper += data[i + 1]; upperCount++; }
        if (alpha > 100 && y < height * 0.40) { lower += data[i + 1]; lowerCount++; }
      }
      if (x > width * 0.2 && x < width * 0.8 && top >= 0) peaks.add(top);
    }
    expect(border).toBe(0);
    expect(solid).toBeGreaterThan(width * height * 0.15);
    expect(visible).toBeLessThan(width * height * 0.75);
    expect(peaks.size).toBeGreaterThan(12);
    expect(upperCount).toBeGreaterThan(width);
    expect(lowerCount).toBeGreaterThan(width);
    expect(upper / upperCount).toBeGreaterThan(lower / lowerCount + 15);
    const scene = new THREE.Scene();
    buildChroniclesCampaignExterior(scene, { coarsePointer: coarse, scenePlan: {
      mapId: bannerRoad.id, regionKind: bannerRoad.regionKind, biome: bannerRoad.biome,
      width: 21, height: 15, grid: bannerRoad.grid, center: { x: 10, y: 7 },
      landscape: bannerRoad.landscape, scenery: [], content: [],
    } });
    const actual = scene.getObjectByName('swordhaven-cloud-0').getObjectByName('cloud-soft-bank');
    expect(Buffer.compare(Buffer.from(actual.material.map.image.data), Buffer.from(data))).toBe(0);
  });

  it('stays centred on a moving camera without rotating with player yaw', () => {
    const dome = createSwordhavenSkyDome(new THREE.Vector3(-25, 30, -65).normalize(), true);
    const cloud = dome.getObjectByName('chronicles-sky-cloud-panorama');
    expect(cloud).toBeTruthy();
    expect(cloud.parent).toBe(dome);
    expect(dome.children.filter(child => child.name === cloud.name)).toHaveLength(1);
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(16, 1.8, -22);
    camera.rotation.y = 1.2;
    dome.onBeforeRender(null, null, camera);
    expect(cloud.getWorldPosition(new THREE.Vector3()).distanceTo(camera.position)).toBeLessThan(1e-5);
    expect(cloud.getWorldQuaternion(new THREE.Quaternion()).angleTo(new THREE.Quaternion()))
      .toBeLessThan(1e-5);
    camera.position.set(-41, 2.4, 3);
    camera.rotation.y = Math.PI;
    dome.onBeforeRender(null, null, camera);
    expect(cloud.getWorldPosition(new THREE.Vector3()).distanceTo(camera.position)).toBeLessThan(1e-5);
    expect(cloud.getWorldQuaternion(new THREE.Quaternion()).angleTo(new THREE.Quaternion()))
      .toBeLessThan(1e-5);
  });

  it('fades the low skyline into actual regional fog, preserving higher clouds and rewind', () => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xb4d4df);
    scene.fog = new THREE.Fog(0xb4d4df, 55, 140);
    const dome = createSwordhavenSkyDome(new THREE.Vector3(-25, 30, -65).normalize(), true);
    scene.add(dome);
    addSwordhavenClouds(dome, true);
    const sun = new THREE.DirectionalLight(0xffe6ba, 1.88);
    sun.name = 'chronicles-campaign-sun';
    scene.add(sun);
    scene.add(new THREE.HemisphereLight(0xd4e9ff, 0x60734b, 1.12));
    const panorama = dome.getObjectByName('chronicles-sky-cloud-panorama').material;
    const foreground = dome.getObjectByName('swordhaven-cloud-0')
      .getObjectByName('cloud-soft-bank').material;
    const colors = dome.geometry.getAttribute('color');
    const positions = dome.geometry.getAttribute('position');
    const horizonIndex = Array.from({ length: positions.count }, (_, i) => i)
      .find(i => Math.abs(positions.getY(i)) < 0.001);
    const topIndex = Array.from({ length: positions.count }, (_, i) => i)
      .find(i => positions.getY(i) > 61.9);
    const sample = (index) => new THREE.Color(
      colors.getX(index), colors.getY(index), colors.getZ(index));
    const colorDistance = (a, b) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
    const region = { mapId: 'swordhaven-first-book', regionKind: 'settlement' };
    const samples = Array.from({ length: 160 }, (_, day) => day * 1440 + 12 * 60 + 45);
    const weatherKind = (minute) => chroniclesRegionalWeather({
      ...region, worldMinutes: minute,
    })?.kind;
    const clear = samples.find(minute => weatherKind(minute) === 'clear');
    const fog = samples.find(minute => weatherKind(minute) === 'fog');
    expect(clear).toBeDefined();
    expect(fog).toBeDefined();
    expect(chroniclesRegionalWeatherTransition({
      ...region, worldMinutes: fog,
    }).fog).toBeGreaterThan(0.8);
    const cycle = createChroniclesExteriorDaylight(scene, { toneMappingExposure: 1.08 }, region);
    const initialCount = scene.children.length;
    cycle.sync(clear);
    const clearSkyline = sample(horizonIndex);
    const clearPanorama = panorama.color.clone();
    const clearForeground = foreground.color.clone();
    const clearOpacity = panorama.opacity;
    const baselineFogFar = scene.fog.far;
    cycle.sync(fog);
    const fogColor = scene.fog.color;
    expect(scene.fog.far).toBeLessThan(baselineFogFar);
    const weather = chroniclesRegionalWeatherTransition({ ...region, worldMinutes: fog });
    // Compare the SAME horizon before/after fogging. The natural zenith
    // happens to be close to fog grey on some days, so comparing altitude
    // colours directly is not a valid measure of atmospheric integration.
    const bareHorizon = new THREE.Color(0xb8dce9)
      .lerp(new THREE.Color(0x74838e), weather.clouds * 0.55);
    expect(colorDistance(sample(horizonIndex), fogColor))
      .toBeLessThan(colorDistance(bareHorizon, fogColor) * 0.55);
    expect(colorDistance(sample(topIndex), fogColor)).toBeGreaterThan(0.1);
    const unattenuated = new THREE.Color(0x3b4a5e)
      .lerp(new THREE.Color(0xc4cdd4), 1)
      .lerp(new THREE.Color(0x7d8993), weather.clouds * 0.62);
    const farVeil = colorDistance(panorama.color, unattenuated);
    const nearVeil = colorDistance(foreground.color, unattenuated);
    expect(farVeil).toBeGreaterThan(0.015);
    expect(nearVeil).toBeGreaterThan(0);
    expect(farVeil).toBeGreaterThan(nearVeil * 2);
    expect(panorama.opacity).toBeLessThan(0.11 + weather.clouds * 0.79);
    expect(panorama.fog).toBe(false);
    expect(scene.children.length).toBe(initialCount);
    cycle.sync(clear);
    expect(colorDistance(sample(horizonIndex), clearSkyline)).toBeLessThan(1e-6);
    expect(colorDistance(panorama.color, clearPanorama)).toBeLessThan(1e-6);
    expect(colorDistance(foreground.color, clearForeground)).toBeLessThan(1e-6);
    expect(panorama.opacity).toBeCloseTo(clearOpacity);
    expect(scene.fog.far).toBeCloseTo(baselineFogFar);
    expect(scene.children.length).toBe(initialCount);
  });

  it.each([false, true])('shows legible clear-day Banner Road clouds at mobile=%s without altering weather or other regions', (coarse) => {
    const region = { mapId: 'banner-road-first-book', regionKind: 'wilderness' };
    const sampleDays = Array.from({ length: 180 }, (_, day) => day * 1440 + 12 * 60 + 45);
    const kind = t => chroniclesRegionalWeather({ ...region, worldMinutes: t })?.kind;
    const clear = sampleDays.find(t => kind(t) === 'clear');
    const cloudy = sampleDays.find(t => kind(t) === 'cloudy');
    const night = Array.from({ length: 180 }, (_, day) =>
      day * 1440 + 23 * 60 + 45).find(t => kind(t) === 'clear');
    expect(clear).toBeDefined();
    expect(cloudy).toBeDefined();
    expect(night).toBeDefined();
    const make = mapId => {
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0xb4d4df);
      scene.fog = new THREE.Fog(0xb4d4df, 55, 140);
      const dome = createSwordhavenSkyDome(new THREE.Vector3(-25, 30, -65).normalize(), coarse);
      if (mapId === 'banner-road-first-book') addSwordhavenClouds(dome, coarse);
      scene.add(dome);
      const sun = new THREE.DirectionalLight(0xffe6ba, 1.88);
      sun.name = 'chronicles-campaign-sun';
      scene.add(sun);
      scene.add(new THREE.HemisphereLight(0xd4e9ff, 0x60734b, 1.12));
      const material = dome.getObjectByName('chronicles-sky-cloud-panorama').material;
      const cycle = createChroniclesExteriorDaylight(scene, { toneMappingExposure: 1.08 },
        { mapId, regionKind: 'wilderness' });
      return { scene, cycle, material, dome,
        bank: dome.getObjectByName('swordhaven-cloud-0')?.getObjectByName('cloud-soft-bank') };
    };
    const banner = make('banner-road-first-book');
    const other = make('terra-c4');
    const initialCount = banner.scene.children.length;
    const originalAtlas = banner.material.map;
    const expected = (t, withBoost) => {
      const weather = chroniclesRegionalWeatherTransition({
        mapId: withBoost ? region.mapId : 'terra-c4', regionKind: 'wilderness',
        worldMinutes: t,
      });
      const daylight = chroniclesExteriorDaylightProfile(t).daylight;
      const clearDaylight = 1 - THREE.MathUtils.smoothstep(weather.clouds, 0.08, 0.48);
      const fogVeil = 1 - weather.fog * 0.74 * 0.18;
      return (0.11 + weather.clouds * 0.79
        + (0.24 + (withBoost ? 0.32 : 0)) * clearDaylight * daylight)
        * fogVeil;
    };
    banner.cycle.sync(clear);
    other.cycle.sync(clear);
    const daytimeOpacity = banner.material.opacity;
    expect(daytimeOpacity).toBeCloseTo(expected(clear, true), 5);
    expect(other.material.opacity).toBeCloseTo(expected(clear, false), 5);
    expect(banner.bank).toBeTruthy();
    expect(other.bank).toBeUndefined();
    const weatherClear = chroniclesRegionalWeatherTransition({
      ...region, worldMinutes: clear,
    });
    const clearDaylight = 1 - THREE.MathUtils.smoothstep(weatherClear.clouds, 0.08, 0.48);
    const originalBankOpacity = 0.19 + weatherClear.clouds * 0.50;
    const visibleBankOpacity = originalBankOpacity
      + 0.36 * clearDaylight * chroniclesExteriorDaylightProfile(clear).daylight;
    expect(banner.bank.material.opacity).toBeCloseTo(visibleBankOpacity, 5);
    expect(visibleBankOpacity).toBeGreaterThan(0.53);
    const visibleBankTint = banner.bank.material.color.clone();
    // Hex sRGB colours are stored in linear space by THREE.Color; compare
    // against the actual pre-boost cloud material instead of an sRGB number.
    expect(visibleBankTint.r)
      .toBeGreaterThan(new THREE.Color(0xc4cdd4).r + 0.04);
    // This is the measured AFTER-sync midday cloud strength. The old
    // constructor-only edit was silently replaced before the first frame.
    expect(daytimeOpacity).toBeGreaterThan(0.64);
    expect(daytimeOpacity).toBeLessThan(0.76);
    expect(banner.dome.getObjectByName('chronicles-sky-cloud-panorama').material.map)
      .toBe(originalAtlas);
    expect(banner.scene.children.length).toBe(initialCount);
    banner.cycle.sync(cloudy);
    expect(banner.material.opacity).toBeCloseTo(expected(cloudy, true), 5);
    expect(banner.material.opacity).toBeLessThan(daytimeOpacity);
    const cloudyWeather = chroniclesRegionalWeatherTransition({ ...region, worldMinutes: cloudy });
    expect(banner.bank.material.opacity).toBeCloseTo(0.19 + cloudyWeather.clouds * 0.50, 5);
    banner.cycle.sync(night);
    expect(banner.material.opacity).toBeCloseTo(expected(night, true), 5);
    expect(banner.material.opacity).toBeLessThan(0.25);
    const nightWeather = chroniclesRegionalWeatherTransition({ ...region, worldMinutes: night });
    expect(banner.bank.material.opacity).toBeCloseTo(0.19 + nightWeather.clouds * 0.50, 5);
    banner.cycle.sync(clear);
    expect(banner.material.opacity).toBeCloseTo(daytimeOpacity, 5);
    expect(banner.bank.material.opacity).toBeCloseTo(visibleBankOpacity, 5);
    expect(banner.bank.material.color.equals(visibleBankTint)).toBe(true);
    expect(banner.scene.children.length).toBe(initialCount);
  });

  it('matches persisted clear/rain transitions and reverses on restoring a save', () => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xb4d4df);
    scene.fog = new THREE.Fog(0xb4d4df, 55, 140);
    const dome = createSwordhavenSkyDome(new THREE.Vector3(-25, 30, -65).normalize(), true);
    scene.add(dome);
    const sun = new THREE.DirectionalLight(0xffe6ba, 1.88);
    sun.name = 'chronicles-campaign-sun';
    scene.add(sun);
    scene.add(new THREE.HemisphereLight(0xd4e9ff, 0x60734b, 1.12));
    const material = dome.getObjectByName('chronicles-sky-cloud-panorama').material;
    const region = { mapId: 'swordhaven-first-book', regionKind: 'settlement' };
    const times = Array.from({ length: 160 }, (_, day) => day * 1440 + 12 * 60 + 45);
    const weatherAt = (t) => chroniclesRegionalWeather({ ...region, worldMinutes: t })?.kind;
    const clear = times.find(t => weatherAt(t) === 'clear');
    const cloudy = times.find(t => weatherAt(t) === 'cloudy');
    const rain = times.find(t => weatherAt(t) === 'rain');
    const clearNight = Array.from({ length: 160 }, (_, day) =>
      day * 1440 + 23 * 60 + 45).find(t => weatherAt(t) === 'clear');
    expect(clear).toBeDefined();
    expect(cloudy).toBeDefined();
    expect(rain).toBeDefined();
    expect(clearNight).toBeDefined();
    const cycle = createChroniclesExteriorDaylight(scene, { toneMappingExposure: 1.08 }, region);
    const objectCount = scene.children.length;
    cycle.sync(clear);
    const clearOpacity = material.opacity;
    const clearColor = material.color.clone();
    // Daylight reveals existing sparse cloud silhouettes without changing
    // actual regional coverage, the atlas or the 360-degree seam.
    expect(clearOpacity).toBeGreaterThan(0.36);
    expect(clearOpacity).toBeLessThan(0.41);
    // A numeric alpha change alone was nearly invisible. Clear daylight
    // must also uncover pale cloud crowns without tinting cloudy weather.
    expect(clearColor.r).toBeGreaterThan(0.75);
    expect(clearColor.g).toBeGreaterThan(0.78);
    expect(clearColor.b).toBeGreaterThan(0.80);
    expect(cycle.sync(clear)).toBe(false);
    cycle.sync(cloudy);
    const clouds = chroniclesRegionalWeatherTransition({ ...region, worldMinutes: cloudy });
    // Cloudy weather must keep the previous opacity envelope; the new
    // visibility boost belongs only to low-cloud daytime.
    expect(material.opacity).toBeCloseTo((0.11 + clouds.clouds * 0.79)
      * (1 - clouds.fog * 0.74 * 0.18), 5);
    const cloudyBase = new THREE.Color(0xc4cdd4)
      .lerp(new THREE.Color(0x7d8993), clouds.clouds * 0.62)
      .lerp(scene.fog.color, clouds.fog * 0.74 * 0.50);
    expect(material.color.r).toBeCloseTo(cloudyBase.r, 5);
    expect(material.color.g).toBeCloseTo(cloudyBase.g, 5);
    expect(material.color.b).toBeCloseTo(cloudyBase.b, 5);
    cycle.sync(clearNight);
    const night = chroniclesRegionalWeatherTransition({ ...region, worldMinutes: clearNight });
    expect(night.clouds).toBeCloseTo(0.04);
    expect(material.opacity).toBeCloseTo(0.11 + night.clouds * 0.79, 5);
    cycle.sync(rain);
    expect(material.opacity).toBeGreaterThan(clearOpacity);
    expect(material.color.equals(clearColor)).toBe(false);
    cycle.sync(clear);
    expect(material.opacity).toBeCloseTo(clearOpacity);
    expect(material.color.equals(clearColor)).toBe(true);
    expect(scene.children.length).toBe(objectCount);
  });
});
