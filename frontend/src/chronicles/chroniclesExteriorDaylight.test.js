import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createSwordhavenSkyDome } from './chroniclesSwordhaven3D.js';
import { CHRONICLES_WEATHER_PERIOD_MINUTES, chroniclesRegionalWeather, chroniclesRegionalWeatherTransition } from './chroniclesRegionalWeather.js';
import { chroniclesTownRainWetness } from './chroniclesTownRainPavement.js';
import { buildChroniclesCampaignExterior, createBannerRoadDistantRidge } from './chroniclesCampaignExterior3D.js';
import swordhavenFirstBook from './maps/swordhaven-first-book.json';
import bannerRoadFirstBook from './maps/banner-road-first-book.json';
import { chroniclesExteriorDaylightProfile, createChroniclesExteriorDaylight, chroniclesBannerWoodlandLight, chroniclesTerraDaySky } from './chroniclesExteriorDaylight.js';
import { chroniclesSeasonalSunTimes } from './chroniclesWorldTime.js';

function outdoors() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xb4d4df);
  scene.fog = new THREE.Fog(0xb4d4df, 55, 140);
  const dome = createSwordhavenSkyDome(new THREE.Vector3(-25, 30, -65).normalize());
  scene.add(dome);
  const sun = new THREE.DirectionalLight(0xffe6ba, 1.88);
  sun.name = 'chronicles-campaign-sun';
  scene.add(sun);
  const hemi = new THREE.HemisphereLight(0xd4e9ff, 0x60734b, 1.12);
  scene.add(hemi);
  const renderer = { toneMappingExposure: 1.08 };
  return { scene, dome, sun, hemi, renderer };
}

describe('Terra solar cycle', () => {
  it.each([false, true])('renders a seamless distant C3 ridge with bounded geometry and solar tint (coarse=%s)', coarsePointer => {
    const scene = new THREE.Scene();
    const map = bannerRoadFirstBook;
    const plan = { mapId: map.id, regionKind: 'wilderness', biome: map.biome,
      width: 21, height: 15, center: { x: 10, y: 7 }, grid: map.grid, content: [], scenery: [] };
    buildChroniclesCampaignExterior(scene, { scenePlan: plan, coarsePointer });
    const dome = scene.getObjectByName('swordhaven-sky-dome');
    const ridge = dome.getObjectByName('chronicles-banner-distant-ridge');
    expect(ridge).toBeInstanceOf(THREE.Mesh);
    expect(ridge.parent).toBe(dome);
    expect(ridge.material.depthWrite).toBe(false);
    expect(ridge.material.fog).toBe(false);
    expect(ridge.renderOrder).toBeGreaterThan(dome.renderOrder);
    expect(ridge.renderOrder).toBeLessThan(0);
    expect(ridge.geometry.index.count / 3).toBe(coarsePointer ? 192 : 288);
    expect(ridge.material.transparent).toBe(true);
    expect(ridge.material.forceSinglePass).toBe(true);
    expect(ridge.renderOrder).toBeGreaterThan(dome.getObjectByName('chronicles-sky-cloud-panorama').renderOrder);
    const p = ridge.geometry.getAttribute('position');
    const colors = ridge.geometry.getAttribute('color');
    expect(colors.itemSize).toBe(4);
    expect(colors.count).toBe(p.count);
    const v = i => new THREE.Vector3().fromBufferAttribute(p, i);
    for (let i = 0; i < 3; i++) {
      expect(v(i)).toEqual(v(p.count - 3 + i));
      expect(colors.getW(i)).toBe(colors.getW(p.count - 3 + i));
    }
    for (let i = 0; i < p.count; i += 3) {
      expect(Math.hypot(p.getX(i), p.getZ(i))).toBeCloseTo(55, 4);
      expect(p.getY(i)).toBe(-7);
      expect(p.getY(i + 2)).toBeGreaterThan(1);
      expect(p.getY(i + 2)).toBeLessThan(10);
      expect(p.getY(i + 2) - p.getY(i + 1)).toBeCloseTo(0.85, 5);
      expect(colors.getW(i)).toBeCloseTo(0.92);
      expect(colors.getW(i + 1)).toBeCloseTo(0.68);
      expect(colors.getW(i + 2)).toBe(0);
    }
    // Broad slope pigments remain periodic, with subdued crest contrast.
    const baseRed = [], crestRed = [];
    for (let i = 0; i < p.count; i += 3) {
      baseRed.push(colors.getX(i));
      crestRed.push(colors.getX(i + 1));
      for (const get of ['getX', 'getY', 'getZ']) {
        expect(colors[get](i + 1)).toBe(colors[get](i + 2));
        if (i > 0) expect(Math.abs(colors[get](i) - colors[get](i - 3))).toBeLessThan(0.03);
      }
    }
    const spread = values => Math.max(...values) - Math.min(...values);
    expect(spread(baseRed)).toBeGreaterThan(0.05);
    expect(spread(crestRed)).toBeLessThan(spread(baseRed));
    for (let i = 0; i < 3; i++) {
      for (const get of ['getX', 'getY', 'getZ']) {
        expect(colors[get](i)).toBe(colors[get](p.count - 3 + i));
      }
    }
    const copy = createBannerRoadDistantRidge(coarsePointer);
    expect(copy.geometry.getAttribute('position').array).toEqual(p.array);
    expect(copy.geometry.getAttribute('color').array).toEqual(colors.array);
    const cycle = createChroniclesExteriorDaylight(scene, { toneMappingExposure: 1.08 }, plan);
    cycle.sync(720);
    const noon = ridge.material.color.clone();
    cycle.sync(1320);
    const night = ridge.material.color.clone();
    expect(noon.r + noon.g + noon.b).toBeGreaterThan(night.r + night.g + night.b);
    expect(cycle.sync(1320)).toBe(false);
    const other = new THREE.Scene();
    buildChroniclesCampaignExterior(other, { scenePlan: { ...plan, mapId: 'terra-c4' }, coarsePointer });
    expect(other.getObjectByName(ridge.name)).toBeUndefined();
    copy.geometry.dispose();
    copy.material.dispose();
  });

  it('uses persisted minutes with smooth dawn/dusk boundaries and correct solar orientation', () => {
    expect(chroniclesExteriorDaylightProfile(480).daylight).toBe(1);
    expect(chroniclesExteriorDaylightProfile(1320).daylight).toBe(0);
    expect(chroniclesExteriorDaylightProfile(360).sun.y).toBeCloseTo(0, 6);
    expect(chroniclesExteriorDaylightProfile(720).sun.y).toBeGreaterThan(0.8);
    expect(chroniclesExteriorDaylightProfile(1320).sunVisible).toBe(false);
    expect(chroniclesExteriorDaylightProfile(1080).daylight).toBeGreaterThan(0);
    const summer = 84 * 1440, winter = 252 * 1440;
    expect(chroniclesExteriorDaylightProfile(summer + 19 * 60).daylight).toBeGreaterThan(0);
    expect(chroniclesExteriorDaylightProfile(winter + 19 * 60).daylight).toBe(0);
    expect(chroniclesExteriorDaylightProfile(summer + 19 * 60).sunVisible).toBe(true);
    expect(chroniclesExteriorDaylightProfile(winter + 19 * 60).sunVisible).toBe(false);
    expect(chroniclesExteriorDaylightProfile(winter + 17 * 60).daylight)
      .toBeLessThan(chroniclesExteriorDaylightProfile(summer + 17 * 60).daylight);
    expect(chroniclesExteriorDaylightProfile(480 + 1440).minute).toBe(480);
    expect(chroniclesExteriorDaylightProfile(NaN).minute).toBe(480);
  });

  it.each([84, 252])('keeps summer/winter sunrise and sunset color on the sun-facing horizon (day %s)', (day) => {
    const { scene, dome, renderer } = outdoors();
    const cycle = createChroniclesExteriorDaylight(scene, renderer);
    const positions = dome.geometry.getAttribute('position');
    const colors = dome.geometry.getAttribute('color');
    const atHorizon = (sun, opposite = false) => {
      const solar = new THREE.Vector3(sun.x, 0, sun.z).normalize()
        .multiplyScalar(opposite ? -1 : 1);
      let chosen = -1;
      let best = -Infinity;
      for (let i = 0; i < positions.count; i += 1) {
        const vector = new THREE.Vector3(
          positions.getX(i), positions.getY(i), positions.getZ(i),
        ).normalize();
        const alignment = vector.x * solar.x + vector.z * solar.z;
        const score = alignment - 4 * Math.abs(vector.y);
        if (score > best) { chosen = i; best = score; }
      }
      return new THREE.Color(colors.getX(chosen), colors.getY(chosen), colors.getZ(chosen));
    };
    const date = day * 1440;
    const solar = chroniclesSeasonalSunTimes(date);
    for (const minutes of [Math.round(solar.sunrise * 60), Math.round(solar.sunset * 60)]) {
      const worldMinutes = date + minutes;
      const profile = chroniclesExteriorDaylightProfile(worldMinutes);
      expect(profile.twilight).toBeGreaterThan(0.99);
      expect(cycle.sync(worldMinutes)).toBe(true);
      const front = atHorizon(profile.sun);
      const back = atHorizon(profile.sun, true);
      expect(front.r).toBeGreaterThan(back.r + 0.13);
      expect(front.r - front.b).toBeGreaterThan(back.r - back.b + 0.18);
      // A repeated render or camera yaw must not animate the sun or redraw it.
      expect(cycle.sync(worldMinutes)).toBe(false);
    }
    const night = date + 23 * 60;
    expect(cycle.sync(night)).toBe(true);
    const profile = chroniclesExteriorDaylightProfile(night);
    // Gaussian twilight decays asymptotically rather than becoming exactly zero.
    // At night any remaining azimuth tint must be well below visual perception.
    expect(Math.abs(atHorizon(profile.sun).r - atHorizon(profile.sun, true).r))
      .toBeLessThan(0.001);
    const count = scene.children.length;
    expect(cycle.sync(date + 12 * 60)).toBe(true);
    expect(scene.children.length).toBe(count);
  });

  it('keeps genuine clear sunsets warmer than overcast sunsets and restores them on reload', () => {
    const region = { mapId: 'swordhaven-first-book', regionKind: 'settlement' };
    const sunset = (kind) => {
      for (let day = 0; day < 160; day += 1) {
        const date = day * 1440;
        const time = date + Math.round(chroniclesSeasonalSunTimes(date).sunset * 60);
        const reported = chroniclesRegionalWeather({ ...region, worldMinutes: time });
        const actual = chroniclesRegionalWeatherTransition({ ...region, worldMinutes: time });
        if (reported.kind === kind && actual.progress > 0.99
          && (kind === 'clear' ? actual.clouds < 0.08 : actual.clouds > 0.54)) {
          return time;
        }
      }
      return null;
    };
    const clearTime = sunset('clear');
    const overcastTime = sunset('cloudy');
    expect(clearTime).not.toBeNull();
    expect(overcastTime).not.toBeNull();
    const { scene, dome, renderer } = outdoors();
    const cycle = createChroniclesExteriorDaylight(scene, renderer, region);
    const positions = dome.geometry.getAttribute('position');
    const colors = dome.geometry.getAttribute('color');
    const initialObjects = scene.children.length;
    const snapshot = (minute) => {
      expect(cycle.sync(minute)).toBe(true);
      const { sun } = chroniclesExteriorDaylightProfile(minute);
      const horizontal = new THREE.Vector3(sun.x, 0, sun.z).normalize();
      let best = -Infinity;
      let index = 0;
      for (let i = 0; i < positions.count; i += 1) {
        const direction = new THREE.Vector3(
          positions.getX(i), positions.getY(i), positions.getZ(i),
        ).normalize();
        const score = direction.dot(horizontal) - 4 * Math.abs(direction.y);
        if (score > best) { best = score; index = i; }
      }
      return new THREE.Color(colors.getX(index), colors.getY(index), colors.getZ(index));
    };
    const clear = snapshot(clearTime);
    const cloudy = snapshot(overcastTime);
    expect(clear.r - clear.b).toBeGreaterThan(cloudy.r - cloudy.b + 0.08);
    expect(clear.r).toBeGreaterThan(cloudy.r);
    const restored = snapshot(clearTime);
    expect(restored.r).toBeCloseTo(clear.r, 6);
    expect(restored.g).toBeCloseTo(clear.g, 6);
    expect(restored.b).toBeCloseTo(clear.b, 6);
    expect(scene.children.length).toBe(initialObjects);
  });

  it('uses existing lights and sky vertices, hides sun at night and restores sunrise', () => {
    const { scene, dome, sun, hemi, renderer } = outdoors();
    const apply = createChroniclesExteriorDaylight(scene, renderer);
    const count = scene.children.length;
    expect(apply).not.toBeNull();
    expect(apply.sync(480)).toBe(true);
    const lit = sun.intensity;
    const ambient = hemi.intensity;
    const brightSky = dome.geometry.getAttribute('color').getY(0);
    expect(apply.sync(480)).toBe(false); // no re-upload on in-place rotation
    expect(apply.sync(22 * 60)).toBe(true);
    expect(sun.intensity).toBeLessThan(lit);
    expect(hemi.intensity).toBeLessThan(ambient);
    expect(hemi.intensity).toBeGreaterThan(0.4);
    expect(sun.position.y).toBeGreaterThan(0); // moonlight never illuminates from below ground
    expect(dome.getObjectByName('swordhaven-sun-disc').visible).toBe(false);
    expect(dome.getObjectByName('swordhaven-sun-halo').visible).toBe(false);
    expect(dome.geometry.getAttribute('color').getY(0)).toBeLessThan(brightSky);
    expect(renderer.toneMappingExposure).toBeGreaterThan(0.9);
    expect(scene.children.length).toBe(count);
    expect(apply.sync(480)).toBe(true);
    expect(dome.getObjectByName('swordhaven-sun-disc').visible).toBe(true);
    expect(sun.intensity).toBeCloseTo(lit);
    expect(hemi.intensity).toBeCloseTo(ambient);
  });

  it.each([true, false])('reveals sparse warm town windows and brighter existing wall lanterns at night (coarse=%s)', (coarsePointer) => {
    const scene = new THREE.Scene();
    const grid = swordhavenFirstBook.grid;
    buildChroniclesCampaignExterior(scene, {
      coarsePointer,
      scenePlan: {
        mapId: swordhavenFirstBook.id, regionKind: 'settlement',
        width: grid[0].length, height: grid.length, center: { x: 9, y: 7 },
        grid,
        // Build the real merchant fronts, not only anonymous houses:
        // an empty content list has no shop plaques to illuminate.
        content: swordhavenFirstBook.interactables
          .filter(entry => String(entry.visualType || '').startsWith('building-'))
          .map(entry => ({ ...entry, position: { x: entry.x, y: entry.y } })),
        landscape: swordhavenFirstBook.landscape,
      },
    });
    const panes = scene.getObjectByName('chronicles-town-street-window-panes');
    const glows = scene.getObjectByName('chronicles-town-street-window-night-glow');
    const lanterns = scene.getObjectByName('chronicles-town-wall-lantern-glass');
    expect(glows).toBeInstanceOf(THREE.InstancedMesh);
    expect(glows.count).toBeGreaterThan(0);
    expect(glows.count).toBeLessThan(panes.count / 3);
    expect(glows.material).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect(glows.userData.chroniclesDecorativeOnly).toBe(true);
    expect(glows.visible).toBe(false);
    expect(lanterns).toBeInstanceOf(THREE.InstancedMesh);
    const shopPlaques = [];
    scene.traverse((object) => {
      if (object.name === 'swordhaven-shop-nameplate') shopPlaques.push(object);
    });
    expect(shopPlaques.length).toBeGreaterThan(0);
    for (const plaque of shopPlaques) {
      expect(plaque.getObjectByName('shop-nameplate-lettering').material)
        .toBeInstanceOf(THREE.MeshStandardMaterial);
      const flames = plaque.getObjectByName('shop-sign-torch-flames');
      expect(flames?.userData.chroniclesDecorativeOnly).toBe(true);
      expect(flames?.visible).toBe(false);
      expect(plaque.getObjectByName('shop-sign-torch-sconces')).toBeTruthy();
      expect(plaque.getObjectByName('shop-sign-torch-hoods')).toBeTruthy();
      expect(plaque.parent.getObjectByName('shop-sign-torch-wallwash')?.visible).toBe(false);
    }
    const countLights = () => {
      let count = 0;
      scene.traverse((object) => { if (object.isLight) count += 1; });
      return count;
    };
    const lightsBefore = countLights();
    const lampDayIntensity = lanterns.material.emissiveIntensity;
    const renderer = { toneMappingExposure: 1.08 };
    const cycle = createChroniclesExteriorDaylight(scene, renderer);
    expect(cycle.sync(8 * 60)).toBe(true);
    expect(glows.visible).toBe(false);
    expect(glows.material.opacity).toBe(0);
    expect(lanterns.material.emissiveIntensity).toBeCloseTo(lampDayIntensity);
    for (const plaque of shopPlaques) {
      expect(plaque.getObjectByName('shop-nameplate-lettering').material.emissiveIntensity).toBe(0);
      expect(plaque.getObjectByName('shop-sign-torch-flames').visible).toBe(false);
      expect(plaque.parent.getObjectByName('shop-sign-torch-wallwash').visible).toBe(false);
      expect(plaque.parent.getObjectByName('shop-sign-torch-wallwash').material.opacity).toBe(0);
    }
    expect(cycle.sync(18 * 60)).toBe(true);
    expect(glows.visible).toBe(true);
    expect(glows.material.opacity).toBeGreaterThan(0);
    expect(glows.material.opacity).toBeLessThan(0.82);
    expect(cycle.sync(22 * 60)).toBe(true);
    expect(glows.material.opacity).toBeCloseTo(0.82);
    expect(lanterns.material.emissiveIntensity).toBeCloseTo(lampDayIntensity + 1.7);
    for (const plaque of shopPlaques) {
      const flames = plaque.getObjectByName('shop-sign-torch-flames');
      const paint = plaque.getObjectByName('shop-nameplate-lettering').material;
      expect(flames.visible).toBe(true);
      expect(flames.userData.outerFire.opacity).toBeCloseTo(0.94);
      expect(flames.userData.innerFire.opacity).toBeCloseTo(0.80);
      expect(paint.emissiveIntensity).toBeCloseTo(0.28);
      const wash = plaque.parent.getObjectByName('shop-sign-torch-wallwash');
      expect(wash.visible).toBe(true);
      expect(wash.material.opacity).toBeCloseTo(0.56);
    }
    expect(countLights()).toBe(lightsBefore);
    // No extra landscape colliders, and the new glow is in the same wall
    // cell as the existing pane, not out in a walkable street.
    const matrix = new THREE.Matrix4();
    glows.getMatrixAt(0, matrix);
    const p = new THREE.Vector3().setFromMatrixPosition(matrix);
    expect(Number.isFinite(p.x) && Number.isFinite(p.z)).toBe(true);
    expect(cycle.sync(22 * 60)).toBe(false);
    expect(cycle.sync(8 * 60)).toBe(true);
    expect(glows.visible).toBe(false);
    expect(glows.material.opacity).toBe(0);
    expect(lanterns.material.emissiveIntensity).toBeCloseTo(lampDayIntensity);
    for (const plaque of shopPlaques) {
      expect(plaque.getObjectByName('shop-sign-torch-flames').visible).toBe(false);
      expect(plaque.parent.getObjectByName('shop-sign-torch-wallwash').visible).toBe(false);
      expect(plaque.parent.getObjectByName('shop-sign-torch-wallwash').material.opacity).toBe(0);
      expect(plaque.getObjectByName('shop-nameplate-lettering').material.emissiveIntensity).toBe(0);
    }
    // A covered brazier continues burning through genuine saved-world rain.
    // Weather cannot switch off protected shop lighting or add shadow lights.
    const rainyNight = Array.from({ length: 180 }, (_, day) => day * 1440 + 22 * 60)
      .find(worldMinutes => chroniclesRegionalWeather({
        mapId: swordhavenFirstBook.id, regionKind: 'settlement', worldMinutes,
      })?.kind === 'rain');
    expect(rainyNight).toBeDefined();
    expect(cycle.sync(rainyNight)).toBe(true);
    for (const plaque of shopPlaques) {
      expect(plaque.getObjectByName('shop-sign-torch-flames').visible).toBe(true);
      expect(plaque.getObjectByName('shop-sign-torch-hoods')).toBeTruthy();
      expect(plaque.parent.getObjectByName('shop-sign-torch-wallwash').visible).toBe(true);
    }
    expect(countLights()).toBe(lightsBefore);
    cycle.sync(8 * 60);
    expect(countLights()).toBe(lightsBefore);
  });

  it('does not add any inhabited windows or lanterns to wild exteriors', () => {
    const scene = new THREE.Scene();
    buildChroniclesCampaignExterior(scene, {
      coarsePointer: true,
      scenePlan: {
        mapId: 'banner-road', regionKind: 'wilderness',
        width: 5, height: 5, center: { x: 2, y: 2 },
        grid: ['#####', '#...#', '#.#.#', '#...#', '#####'],
        content: [],
      },
    });
    expect(scene.getObjectByName('chronicles-town-street-window-night-glow')).toBeUndefined();
    expect(scene.getObjectByName('chronicles-town-wall-lantern-glass')).toBeUndefined();
    expect(createChroniclesExteriorDaylight(scene, { toneMappingExposure: 1 })?.sync(1320)).toBe(true);
  });

  it('sculpts clear C3 daylight but leaves fog, overcast and night lighting unchanged', () => {
    const profile = (y, daylight = 1, sunVisible = true) => ({ sun: { y }, daylight, sunVisible });
    const noon = chroniclesBannerWoodlandLight(profile(0.95), 0, 0);
    const low = chroniclesBannerWoodlandLight(profile(0.15), 0, 0);
    expect(noon.key).toBeCloseTo(1.14);
    expect(noon.fill).toBeCloseTo(0.84);
    expect(noon.warmth).toBe(0);
    expect(low.warmth).toBeGreaterThan(0.4);
    const neutral = { key: 1, fill: 1, warmth: 0 };
    expect(chroniclesBannerWoodlandLight(profile(0.15), 0.8, 0)).toEqual(neutral);
    expect(chroniclesBannerWoodlandLight(profile(0.15), 0, 0.8)).toEqual(neutral);
    expect(chroniclesBannerWoodlandLight(profile(-0.6, 0, false), 0, 0)).toEqual(neutral);
    const partial = chroniclesBannerWoodlandLight(profile(0.4), 0.28, 0.25);
    expect(partial.key).toBeGreaterThan(1);
    expect(partial.key).toBeLessThan(noon.key);
    expect(partial.fill).toBeGreaterThan(noon.fill);
    expect(partial.fill).toBeLessThan(1);
  });

  it('preserves diffuse C3 ground light specifically during golden-hour transitions', () => {
    const low = { sun: { y: 0.067 }, daylight: 0.688, sunVisible: true, twilight: 0.95 };
    const baseline = chroniclesBannerWoodlandLight({ ...low, twilight: 0 }, 0.04, 0);
    const golden = chroniclesBannerWoodlandLight(low, 0.04, 0);
    expect(golden.fill).toBeGreaterThan(baseline.fill + 0.19);
    expect(golden.fill).toBeLessThan(1.17);
    expect(golden.key).toBe(baseline.key);
    expect(golden.warmth).toBe(baseline.warmth);
    expect(chroniclesBannerWoodlandLight(low, 0.8, 0).fill).toBe(1);
    expect(chroniclesBannerWoodlandLight(low, 0, 0.8).fill).toBe(1);
    const noon = { ...low, sun: { y: 0.95 }, twilight: 0, daylight: 1 };
    expect(chroniclesBannerWoodlandLight(noon, 0, 0).fill).toBeCloseTo(0.84);
    expect(chroniclesBannerWoodlandLight({ ...low, daylight: 0, sunVisible: false }, 0, 0).fill).toBe(1);
    const { scene, dome, renderer } = outdoors();
    const region = { mapId: 'banner-road-first-book', regionKind: 'wilderness' };
    const cycle = createChroniclesExteriorDaylight(scene, renderer, region);
    const minute = 2506;
    const p = chroniclesExteriorDaylightProfile(minute);
    const w = chroniclesRegionalWeatherTransition({ ...region, worldMinutes: minute });
    cycle.sync(minute);
    const positions = dome.geometry.getAttribute('position');
    const colors = dome.geometry.getAttribute('color');
    const dir = new THREE.Vector3();
    // Reproduce the old sky colour at one actual north-facing horizon
    // vertex, where the narrow solar glow previously missed most of the view.
    let sample = -1;
    for (let i = 0; i < positions.count; i++) {
      dir.fromBufferAttribute(positions, i).normalize();
      if (Math.abs(dir.y) < 0.001 && Math.abs(dir.x) < 0.01 && dir.z < -0.99) { sample = i; break; }
    }
    expect(sample).toBeGreaterThanOrEqual(0);
    const sun = new THREE.Vector3(p.sun.x, p.sun.y, p.sun.z);
    const facing = Math.max(0, (dir.x * sun.x + dir.z * sun.z) / Math.hypot(sun.x, sun.z));
    const altitude = THREE.MathUtils.smoothstep(dir.y, -0.08, 0.75);
    const rose = 1 - THREE.MathUtils.smoothstep(dir.y, 0.02, 0.64);
    const amber = 1 - THREE.MathUtils.smoothstep(dir.y, -0.04, 0.35);
    const twilight = p.twilight * (1 - w.clouds * 0.62);
    const old = new THREE.Color(0x263b56).lerp(new THREE.Color(0xb8dce9), p.daylight)
      .lerp(new THREE.Color(0x74838e), w.clouds * 0.55)
      .lerp(new THREE.Color(0x09152b).lerp(new THREE.Color(0x65a6d0), p.daylight)
        .lerp(new THREE.Color(0x74838e), w.clouds * 0.72), altitude)
      .lerp(new THREE.Color(0xf7a39d), twilight * facing ** 3 * rose * 0.50)
      .lerp(new THREE.Color(0xffbd78), twilight * facing ** 7 * amber * 0.81)
      .lerp(new THREE.Color(0xffcb97), Math.max(0, dir.dot(sun)) ** 30 * 0.54 * p.daylight);
    expect(w.fog).toBe(0);
    expect(colors.getX(sample) - colors.getZ(sample)).toBeGreaterThan(old.r - old.b + 0.025);
  });

  it('joins clear C3 sky to ground haze without tinting its high sky or other maps', () => {
    const compare = mapId => {
      const region = { mapId, regionKind: 'wilderness' };
      const a = outdoors(), b = outdoors();
      b.scene.fog.color.setHex(0x839da0);
      const minute = 2205;
      const profile = chroniclesExteriorDaylightProfile(minute);
      const weather = chroniclesRegionalWeatherTransition({ ...region, worldMinutes: minute });
      if (mapId === 'banner-road-first-book') {
        expect(profile.daylight).toBeGreaterThan(0.99);
        expect(weather.fog).toBe(0);
        expect(weather.clouds).toBeLessThan(0.08);
      }
      createChroniclesExteriorDaylight(a.scene, a.renderer, region).sync(minute);
      createChroniclesExteriorDaylight(b.scene, b.renderer, region).sync(minute);
      const positions = a.dome.geometry.getAttribute('position');
      const ac = a.dome.geometry.getAttribute('color'), bc = b.dome.geometry.getAttribute('color');
      const direction = new THREE.Vector3();
      const sun = new THREE.Vector3(profile.sun.x, profile.sun.y, profile.sun.z);
      let low = 0, high = 0, maxDifference = 0;
      for (let i = 0; i < positions.count; i++) {
        direction.fromBufferAttribute(positions, i).normalize();
        const delta = new THREE.Vector3().fromBufferAttribute(ac, i)
          .sub(new THREE.Vector3().fromBufferAttribute(bc, i));
        if (mapId === 'banner-road-first-book') {
          const veil = 0.30 * THREE.MathUtils.smoothstep(profile.daylight, 0.90, 1)
            * (1 - profile.twilight)
            * (1 - THREE.MathUtils.smoothstep(direction.y, 0, 0.36));
          const glow = Math.max(0, direction.dot(sun)) ** 30 * 0.54 * profile.daylight;
          const expected = new THREE.Vector3(
            a.scene.fog.color.r - b.scene.fog.color.r,
            a.scene.fog.color.g - b.scene.fog.color.g,
            a.scene.fog.color.b - b.scene.fog.color.b,
          ).multiplyScalar(veil * (1 - glow));
          expect(delta.distanceTo(expected)).toBeLessThan(1e-5);
        }
        if (Math.abs(direction.y) < 0.01) low = Math.max(low, delta.length());
        if (direction.y >= 0.36) high = Math.max(high, delta.length());
        maxDifference = Math.max(maxDifference, delta.length());
      }
      return { low, high, maxDifference, fog: weather.fog };
    };
    const banner = compare('banner-road-first-book');
    expect(banner.low).toBeGreaterThan(0.05);
    expect(banner.high).toBe(0);
    // A non-foggy sample in the generic fixture is unaffected by fog tint.
    const other = compare('terra-c4');
    if (other.fog === 0) expect(other.maxDifference).toBe(0);
    else expect(other.high).toBeLessThan(0.02);
  });

  it('applies woodland contrast to actual light objects, without drift or extra lights', () => {
    const { scene, sun, hemi, renderer } = outdoors();
    const region = { mapId: 'banner-road-first-book', regionKind: 'wilderness' };
    const key = sun.intensity, fill = hemi.intensity;
    const count = scene.children.length;
    const cycle = createChroniclesExteriorDaylight(scene, renderer, region);
    const check = minute => {
      const profile = chroniclesExteriorDaylightProfile(minute);
      const weather = chroniclesRegionalWeatherTransition({ ...region, worldMinutes: minute });
      const clouds = weather?.clouds ?? 0, fog = weather?.fog ?? 0;
      const balance = chroniclesBannerWoodlandLight(profile, clouds, fog);
      expect(cycle.sync(minute)).toBe(true);
      expect(sun.intensity).toBeCloseTo(key * (0.20 + 0.80 * profile.daylight)
        * (1 - clouds * 0.48) * balance.key, 6);
      expect(hemi.intensity).toBeCloseTo(fill * (0.46 + 0.54 * profile.daylight)
        * (1 - clouds * 0.15) * balance.fill, 6);
      const tint = new THREE.Color(0x92b3d8).lerp(new THREE.Color(0xffe6ba), profile.daylight)
        .lerp(new THREE.Color(0xffb36c), balance.warmth);
      expect(sun.color.toArray()).toEqual(tint.toArray());
      expect(scene.children).toHaveLength(count);
      return [sun.intensity, hemi.intensity, ...sun.color.toArray()];
    };
    const first = check(2205);
    check(1320);
    check(360);
    expect(check(2205)).toEqual(first);
    expect(cycle.sync(2205)).toBe(false);
    const generic = outdoors();
    const other = { ...region, mapId: 'terra-c4' };
    const otherCycle = createChroniclesExteriorDaylight(generic.scene, generic.renderer, other);
    otherCycle.sync(2205);
    const p = chroniclesExteriorDaylightProfile(2205);
    const w = chroniclesRegionalWeatherTransition({ ...other, worldMinutes: 2205 });
    expect(generic.sun.intensity).toBeCloseTo(key * (0.20 + 0.80 * p.daylight)
      * (1 - (w?.clouds ?? 0) * 0.48));
    expect(generic.hemi.intensity).toBeCloseTo(fill * (0.46 + 0.54 * p.daylight)
      * (1 - (w?.clouds ?? 0) * 0.15));
  });

  it('lights C3 panorama toward the actual sun without changing clouds elsewhere or at night', () => {
    const { scene, dome, renderer } = outdoors();
    const cloud = dome.getObjectByName('chronicles-sky-cloud-panorama');
    const generic = outdoors();
    const other = generic.dome.getObjectByName(cloud.name);
    const region = { mapId: 'banner-road-first-book', regionKind: 'wilderness' };
    const cycle = createChroniclesExteriorDaylight(scene, renderer, region);
    const otherCycle = createChroniclesExteriorDaylight(generic.scene, generic.renderer,
      { mapId: 'terra-c4', regionKind: 'wilderness' });
    const colors = cloud.geometry.getAttribute('color');
    const p = cloud.geometry.getAttribute('position');
    const atlas = cloud.material.map;
    expect(cloud.material.vertexColors).toBe(true);
    expect(colors.count).toBe(p.count);
    expect(other.geometry.getAttribute('color')).toBeUndefined();
    expect(other.material.vertexColors).toBe(false);
    const clear = 2205;
    cycle.sync(clear);
    otherCycle.sync(clear);
    const profile = chroniclesExteriorDaylightProfile(clear);
    const sun = new THREE.Vector3(profile.sun.x, profile.sun.y, profile.sun.z);
    const direction = new THREE.Vector3();
    let near = 0, far = 0, nearCount = 0, farCount = 0;
    for (let i = 0; i < p.count; i++) {
      direction.fromBufferAttribute(p, i).normalize();
      const r = colors.getX(i), g = colors.getY(i), b = colors.getZ(i);
      expect(Math.min(r, g, b)).toBeGreaterThanOrEqual(0.75);
      expect(Math.max(r, g, b)).toBeLessThanOrEqual(1);
      if (direction.y < 0.12) expect([r, g, b]).toEqual([1, 1, 1]);
      if (direction.y > 0.35 && direction.dot(sun) > 0.75) { near += r; nearCount++; }
      if (direction.y > 0.35 && direction.dot(sun) < 0.1) { far += r; farCount++; }
    }
    expect(nearCount).toBeGreaterThan(0);
    expect(farCount).toBeGreaterThan(0);
    expect(near / nearCount).toBeGreaterThan(far / farCount + 0.03);
    const initial = colors.array.slice();
    const version = colors.version;
    expect(cycle.sync(clear)).toBe(false);
    expect(colors.version).toBe(version);
    cycle.sync(23 * 60 + 45);
    expect(colors.array.every(value => value === 1)).toBe(true);
    cycle.sync(clear);
    expect(colors.array).toEqual(initial);
    expect(cloud.material.map).toBe(atlas);
    expect(other.geometry.getAttribute('color')).toBeUndefined();
  });

  it('boosts the FRAME-VISIBLE Banner Road cloud panorama only after actual clear-day world-time sync', () => {
    const { scene, dome, renderer } = outdoors();
    const clouds = dome.getObjectByName('chronicles-sky-cloud-panorama');
    const region = { mapId: 'banner-road-first-book', regionKind: 'wilderness' };
    // The real 390px/1280px Chromium smoke uses this genuinely clear
    // 12:45 world minute, not a synthetic forced cloud setting.
    const minute = 2205;
    const weather = chroniclesRegionalWeatherTransition({ ...region, worldMinutes: minute });
    expect(weather.clouds).toBeLessThan(0.08);
    expect(clouds.material.opacity).toBeCloseTo(0.11, 5);
    const beforeChildren = scene.children.length;
    const cycle = createChroniclesExteriorDaylight(scene, renderer, region);
    expect(cycle.sync(minute)).toBe(true);
    // A material tweak at scene-construction time used to pass Vitest but
    // produced byte-identical real screenshots because sync overwrote it.
    // Guard the FINAL opacity, while keeping natural clear sky rather than
    // an opaque grey cloud overlay.
    expect(clouds.material.opacity).toBeGreaterThan(0.64);
    expect(clouds.material.opacity).toBeLessThan(0.76);
    expect(clouds.material.transparent).toBe(true);
    expect(clouds.material.depthWrite).toBe(false);
    expect(scene.children).toHaveLength(beforeChildren);
    expect(cycle.sync(minute)).toBe(false);
    expect(clouds.material.opacity).toBeGreaterThan(0.64);
  });

  it('attenuates only the Banner Road extra panorama opacity during real fog transitions', () => {
    const { scene, dome, renderer } = outdoors();
    const region = { mapId: 'banner-road-first-book', regionKind: 'wilderness' };
    const cycle = createChroniclesExteriorDaylight(scene, renderer, region);
    const clouds = dome.getObjectByName('chronicles-sky-cloud-panorama');
    let transition;
    // Find an actual deterministic daytime fog transition, not a mocked weather value.
    for (let t = 0; t < 90 * 1440 && transition === undefined; t += 10) {
      const w = chroniclesRegionalWeatherTransition({ ...region, worldMinutes: t });
      if (w.fog > 0.15 && w.clouds < 0.48
          && chroniclesExteriorDaylightProfile(t).daylight > 0.5) transition = t;
    }
    expect(transition).toBeDefined();
    const w = chroniclesRegionalWeatherTransition({ ...region, worldMinutes: transition });
    const daylight = chroniclesExteriorDaylightProfile(transition).daylight;
    const clear = 1 - THREE.MathUtils.smoothstep(w.clouds, 0.08, 0.48);
    const fogFactor = 1 - THREE.MathUtils.smoothstep(w.fog, 0.05, 0.45);
    const baseline = 0.11 + w.clouds * 0.79 + 0.24 * clear * daylight;
    // The existing horizon-fog pass attenuates the entire panorama after
    // the local C3 adjustment; assert the actual final material opacity.
    const horizonTransmission = 1 - Math.min(1, w.fog * 0.74) * 0.18;
    cycle.sync(transition);
    expect(clouds.material.opacity).toBeCloseTo((baseline + 0.32 * clear * daylight * fogFactor) * horizonTransmission, 6);
    expect(clouds.material.opacity).toBeLessThan((baseline + 0.32 * clear * daylight) * horizonTransmission);
    cycle.sync(2205);
    expect(clouds.material.opacity).toBeGreaterThan(0.64);
    cycle.sync(transition);
    expect(clouds.material.opacity).toBeCloseTo((baseline + 0.32 * clear * daylight * fogFactor) * horizonTransmission, 6);
    const other = outdoors();
    createChroniclesExteriorDaylight(other.scene, other.renderer, { ...region, regionKind: 'outdoor' }).sync(transition);
    expect(other.dome.getObjectByName(clouds.name).material.opacity).toBeCloseTo(baseline * horizonTransmission, 6);
  });

  it('reversibly fades the C3 ridge during actual fog without affecting other regions', () => {
    const { scene, dome, renderer } = outdoors();
    const region = { mapId: 'banner-road-first-book', regionKind: 'wilderness' };
    const ridge = createBannerRoadDistantRidge();
    dome.add(ridge);
    const cycle = createChroniclesExteriorDaylight(scene, renderer, region);
    let fogMinute;
    for (let t = 0; t < 90 * 1440 && fogMinute === undefined; t += 60) {
      if (chroniclesRegionalWeatherTransition({ ...region, worldMinutes: t }).fog > 0.55) fogMinute = t;
    }
    expect(fogMinute).toBeDefined();
    const fog = chroniclesRegionalWeatherTransition({ ...region, worldMinutes: fogMinute }).fog;
    const expected = 1 - 0.45 * THREE.MathUtils.smoothstep(fog, 0.05, 0.85);
    cycle.sync(2205);
    expect(ridge.material.opacity).toBe(1);
    cycle.sync(fogMinute);
    expect(ridge.material.opacity).toBeCloseTo(expected, 6);
    expect(ridge.material.opacity).toBeLessThan(0.7);
    cycle.sync(2205);
    expect(ridge.material.opacity).toBe(1);
    cycle.sync(fogMinute);
    expect(ridge.material.opacity).toBeCloseTo(expected, 6);
    const other = outdoors();
    const otherRidge = createBannerRoadDistantRidge();
    otherRidge.name = 'chronicles-terra-highland-massif';
    other.dome.add(otherRidge);
    createChroniclesExteriorDaylight(other.scene, other.renderer, { ...region, regionKind: 'outdoor' }).sync(fogMinute);
    expect(otherRidge.material.opacity).toBe(1);
    ridge.geometry.dispose();
    ridge.material.dispose();
    otherRidge.geometry.dispose();
    otherRidge.material.dispose();
  });

  it('attenuates daylight and shortens existing fog without adding objects, reversible on save restore', () => {
    const { scene, sun, hemi, renderer } = outdoors();
    const baselineFogNear = scene.fog.near;
    const baselineFogFar = scene.fog.far;
    const region = { mapId: 'terra-marsh', biome: 'marsh', regionKind: 'wilderness' };
    const cycle = createChroniclesExteriorDaylight(scene, renderer, region);
    const children = scene.children.length;
    // Compare fog versus clear at identical 08:00 solar altitude, avoiding
    // false failures caused by different hours rather than cloud cover.
    const samples = Array.from({ length: 90 }, (_, i) => 590 + i * 1440);
    const fogMinute = samples.find(t => chroniclesRegionalWeather({ ...region, worldMinutes: t })?.kind === 'fog');
    const clearMinute = samples.find(t => chroniclesRegionalWeather({ ...region, worldMinutes: t })?.kind === 'clear');
    expect(fogMinute).toBeDefined();
    expect(clearMinute).toBeDefined();
    cycle.sync(clearMinute);
    const clearSun = sun.intensity;
    const clearFill = hemi.intensity;
    expect(scene.fog.near).toBe(baselineFogNear);
    expect(scene.fog.far).toBe(baselineFogFar);
    cycle.sync(fogMinute);
    expect(scene.fog.near).toBeLessThan(baselineFogNear);
    expect(scene.fog.far).toBeLessThan(baselineFogFar);
    expect(scene.fog.far).toBeGreaterThanOrEqual(45);
    expect(sun.intensity).toBeLessThan(clearSun);
    expect(hemi.intensity).toBeLessThan(clearFill);
    expect(scene.children.length).toBe(children);
    cycle.sync(clearMinute);
    expect(scene.fog.near).toBe(baselineFogNear);
    expect(scene.fog.far).toBe(baselineFogFar);
    expect(scene.children.length).toBe(children);
    // The same time in a later day must be reevaluated, not cached by hh:mm.
    expect(cycle.sync(clearMinute + 1440)).toBe(true);
  });

  it.each([true, false])('makes only Swordhaven paving wet after rain, then restores dry cobble (coarse=%s)', (coarsePointer) => {
    const grid = swordhavenFirstBook.grid;
    const scene = new THREE.Scene();
    buildChroniclesCampaignExterior(scene, {
      coarsePointer,
      scenePlan: {
        mapId: swordhavenFirstBook.id, regionKind: 'settlement',
        width: grid[0].length, height: grid.length,
        center: { x: 9, y: 7 }, grid, content: [],
        landscape: swordhavenFirstBook.landscape,
      },
    });
    const roads = scene.getObjectByName('chronicles-campaign-road');
    const puddles = scene.getObjectByName('chronicles-town-rain-puddles');
    expect(puddles).toBeInstanceOf(THREE.InstancedMesh);
    expect(roads).toBeInstanceOf(THREE.InstancedMesh);
    const baseColor = roads.material.color.clone();
    const baseRoughness = roads.material.roughness;
    const baseMetalness = roads.material.metalness;
    let start = null;
    for (let n = 0; n < 100; n++) {
      const t = n * CHRONICLES_WEATHER_PERIOD_MINUTES;
      const w = chroniclesRegionalWeather({ mapId: swordhavenFirstBook.id, regionKind: 'settlement', worldMinutes: t });
      const prev = t > 0 ? chroniclesRegionalWeather({ mapId: swordhavenFirstBook.id, regionKind: 'settlement', worldMinutes: t - 1 }) : null;
      if (w.kind === 'rain' && prev?.kind !== 'rain') { start = t; break; }
    }
    expect(start).not.toBeNull();
    const noonWet = start + 40;
    expect(chroniclesTownRainWetness({
      mapId: swordhavenFirstBook.id, regionKind: 'settlement', worldMinutes: noonWet,
    })).toBe(1);
    const apply = createChroniclesExteriorDaylight(scene, { toneMappingExposure: 1.08 }, {
      mapId: swordhavenFirstBook.id, regionKind: 'settlement',
    });
    const initialCount = scene.children.length;
    apply.sync(noonWet);
    expect(puddles.visible).toBe(true);
    expect(puddles.material.opacity).toBeCloseTo(.76);
    expect(roads.material.color.getHex()).not.toBe(baseColor.getHex());
    expect(roads.material.roughness).toBeCloseTo(.43);
    expect(roads.material.metalness).toBeCloseTo(.14);
    expect(scene.children.length).toBe(initialCount);
    // Deterministic rewind: the same geometry and original dry material come back.
    let clear = null;
    for (let t = start + CHRONICLES_WEATHER_PERIOD_MINUTES;
      t < start + CHRONICLES_WEATHER_PERIOD_MINUTES * 80;
      t += CHRONICLES_WEATHER_PERIOD_MINUTES) {
      if (chroniclesTownRainWetness({ mapId: swordhavenFirstBook.id,
        regionKind: 'settlement', worldMinutes: t + 180 }) === 0) { clear = t + 180; break; }
    }
    expect(clear).not.toBeNull();
    apply.sync(clear);
    expect(puddles.visible).toBe(false);
    expect(puddles.material.opacity).toBe(0);
    expect(roads.material.color.getHex()).toBe(baseColor.getHex());
    expect(roads.material.roughness).toBe(baseRoughness);
    expect(roads.material.metalness).toBe(baseMetalness);
    expect(scene.children.length).toBe(initialCount);
    apply.sync(noonWet);
    expect(puddles.visible).toBe(true);
    expect(puddles.material.opacity).toBeCloseTo(.76);
  });

  it('fades the real 3D fog and sunlight across a weather boundary with no new lights', () => {
    const { scene, sun, renderer } = outdoors();
    const place = { mapId: 'terra-marsh', biome: 'marsh', regionKind: 'wilderness' };
    const boundary = Array.from({ length: 90 }, (_, i) =>
      (i + 1) * CHRONICLES_WEATHER_PERIOD_MINUTES)
      .find(t => {
        const previous = chroniclesRegionalWeather({ ...place, worldMinutes: t - 1 });
        const current = chroniclesRegionalWeather({ ...place, worldMinutes: t });
        return previous.kind !== current.kind
          && previous.fog !== current.fog;
      });
    expect(boundary).toBeDefined();
    const cycle = createChroniclesExteriorDaylight(scene, renderer, place);
    const count = scene.children.length;
    const states = [boundary, boundary + 10, boundary + 20, boundary + 30, boundary + 40]
      .map(minute => {
        cycle.sync(minute);
        return { minute, sun: sun.intensity, fog: scene.fog.far };
      });
    const start = chroniclesRegionalWeatherTransition({ ...place, worldMinutes: boundary });
    const end = chroniclesRegionalWeatherTransition({ ...place, worldMinutes: boundary + 40 });
    expect(start.fog).not.toBe(end.fog);
    expect(states[2].fog).toBeCloseTo((states[0].fog + states[4].fog) / 2);
    // At dawn the sun itself climbs non-linearly: compare the exact saved
    // solar time + blended cloudiness, not an invalid linear sun midpoint.
    const middayWeather = chroniclesRegionalWeatherTransition({ ...place, worldMinutes: boundary + 20 });
    const solar = chroniclesExteriorDaylightProfile(boundary + 20);
    const expectedSun = 1.88 * (0.20 + 0.80 * solar.daylight) * (1 - middayWeather.clouds * 0.48);
    expect(states[2].sun).toBeCloseTo(expectedSun);
    expect(states[1].fog).not.toBe(states[0].fog);
    expect(states[3].fog).not.toBe(states[4].fog);
    expect(scene.children.length).toBe(count);
    cycle.sync(boundary);
    expect(scene.fog.far).toBe(states[0].fog);
  });

  it('does not change the dungeon renderer when no exterior sun is present', () => {
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0a0c0f, 0.034);
    const renderer = { toneMappingExposure: 0.88 };
    expect(createChroniclesExteriorDaylight(scene, renderer)).toBeNull();
    expect(renderer.toneMappingExposure).toBe(0.88);
    expect(scene.fog.color.getHex()).toBe(0x0a0c0f);
  });
});

describe('Terra regional daytime sky pigments', () => {
  it.each([
    ['terra-a2', 'coast'],
    ['terra-d5', 'marsh'],
    ['terra-f4', 'ash'],
  ])('retains %s atmosphere through weather and solar sync', (mapId, biome) => {
    const region = { mapId, biome, regionKind: 'wilderness' };
    const controlRegion = { ...region, regionKind: 'settlement' };
    expect(chroniclesTerraDaySky(region)).not.toBeNull();
    expect(chroniclesTerraDaySky({ mapId, regionKind: 'wilderness' }))
      .toEqual(chroniclesTerraDaySky(region));
    expect(chroniclesTerraDaySky(controlRegion)).toBeNull();
    const local = outdoors(), generic = outdoors();
    const localCycle = createChroniclesExteriorDaylight(local.scene, local.renderer, region);
    const genericCycle = createChroniclesExteriorDaylight(generic.scene, generic.renderer, controlRegion);
    const colors = (fixture) => [...fixture.dome.geometry.getAttribute('color').array];
    const objectCount = local.scene.children.length;
    const noon = Array.from({ length: 180 }, (_, day) => day * 1440 + 765)
      .find(worldMinutes => chroniclesRegionalWeatherTransition({ ...region, worldMinutes }).clouds < 0.08);
    expect(noon).toBeDefined();
    localCycle.sync(noon);
    genericCycle.sync(noon);
    const dayColors = colors(local), genericColors = colors(generic);
    expect(dayColors.some((value, i) => Math.abs(value - genericColors[i]) > 0.04)).toBe(true);
    const night = Math.floor(noon / 1440) * 1440 + 23 * 60;
    localCycle.sync(night);
    genericCycle.sync(night);
    expect(colors(local)).toEqual(colors(generic));
    expect(local.sun.intensity).toBe(generic.sun.intensity);
    expect(localCycle.sync(noon)).toBe(true);
    expect(colors(local)).toEqual(dayColors);
    expect(localCycle.sync(noon)).toBe(false);
    expect(local.scene.children.length).toBe(objectCount);
  });

  it('keeps Banner Road, ordinary hills and settlements on the existing palette', () => {
    for (const region of [
      {},
      { mapId: 'banner-road-first-book', biome: 'plains', regionKind: 'wilderness' },
      { mapId: 'terra-e2', biome: 'hills', regionKind: 'wilderness' },
      { mapId: 'terra-a2', biome: 'coast', regionKind: 'settlement' },
    ]) expect(chroniclesTerraDaySky(region)).toBeNull();
  });
});
