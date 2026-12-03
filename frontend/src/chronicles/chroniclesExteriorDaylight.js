import * as THREE from 'three';
import { chroniclesWorldMinutes, chroniclesSeasonalSunTimes } from './chroniclesWorldTime.js';
import { chroniclesRegionalWeatherTransition } from './chroniclesRegionalWeather.js';
import { chroniclesTownRainWetness } from './chroniclesTownRainPavement.js';
import { animateSwordhavenShopTorches } from './chroniclesSwordhavenShopTorches.js';

// A deterministic 24-hour profile with season-dependent sunrise and sunset.
// The 2-hour twilight transitions follow the real Terra calendar in I.
const DAY = 1440;
const smooth = (t) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};
const clamp01 = (value) => Math.min(1, Math.max(0, value));

export function chroniclesExteriorDaylightProfile(worldMinutes) {
  const minute = chroniclesWorldMinutes(worldMinutes) % DAY;
  const hour = minute / 60;
  const solar = chroniclesSeasonalSunTimes(worldMinutes);
  const daylight = smooth((hour - (solar.sunrise - 1)) / 2)
    * (1 - smooth((hour - (solar.sunset - 1)) / 2));
  const twilight = clamp01(
    Math.exp(-(((hour - solar.sunrise) / 1.1) ** 2))
    + Math.exp(-(((hour - solar.sunset) / 1.1) ** 2)),
  );
  // Solar disc crosses the horizon at the actual seasonal sunrise/sunset;
  // noon stays overhead, and nights remain softly lit and playable.
  const angle = (hour - solar.sunrise) * Math.PI / solar.daylightHours;
  const altitude = Math.sin(angle);
  const azimuth = -Math.cos(angle);
  const sun = new THREE.Vector3(azimuth * 0.88, altitude * 0.93, -0.27).normalize();
  return Object.freeze({
    minute,
    daylight,
    twilight,
    sun: Object.freeze({ x: sun.x, y: sun.y, z: sun.z }),
    sunVisible: altitude > 0.03,
  });
}

// C3's exposed meadow needs stronger separation between sunlit crowns
// and shaded trunks. Preserve the old light balance in fog, cloud and night.
export function chroniclesBannerWoodlandLight(profile, cloudiness, fogStrength) {
  const clear = (1 - THREE.MathUtils.smoothstep(cloudiness, 0.08, 0.48))
    * (1 - THREE.MathUtils.smoothstep(fogStrength, 0.05, 0.45));
  const strength = profile.sunVisible ? clear * profile.daylight : 0;
  const lowSun = 1 - THREE.MathUtils.smoothstep(profile.sun.y, 0.10, 0.55);
  return {
    key: 1 + 0.14 * strength,
    // At low solar altitude, diffuse sky light keeps the path readable
    // even when the directional key barely illuminates horizontal ground.
    fill: 1 - 0.16 * strength + 0.32 * strength * lowSun * (profile.twilight ?? 0),
    warmth: 0.48 * strength * lowSun,
  };
}

// Daytime atmospheric pigments are specific to native wilderness. The
// solar/weather blends still own dawn, dusk, overcast and night; these
// endpoints only replace the generic blue sky that sync used to restore.
const TERRA_SKY_PALETTES = Object.freeze({
  coast: Object.freeze({ zenith: 0x76b5d4, horizon: 0xd0e5e9 }),
  marsh: Object.freeze({ zenith: 0x849d9d, horizon: 0xc1c9b7 }),
  ash: Object.freeze({ zenith: 0x93847e, horizon: 0xcfb49c }),
});
const TERRA_SKY_FALLBACK = Object.freeze({
  'terra-a2': 'coast', 'terra-d5': 'marsh', 'terra-f4': 'ash',
});

export function chroniclesTerraDaySky(region = {}) {
  if (!['wilderness', 'outdoor'].includes(region.regionKind)
      || !/^terra-/.test(String(region.mapId || ''))) return null;
  const biome = region.biome ?? TERRA_SKY_FALLBACK[region.mapId];
  return Object.hasOwn(TERRA_SKY_PALETTES, biome) ? TERRA_SKY_PALETTES[biome] : null;
}

// Updates existing lights and sky vertices only when the game-world minute
// changes. No timers, new light sources, new shadow maps or runtime assets.
// A dungeon lacks the outdoor dome+sun pair and is intentionally ignored.
export function createChroniclesExteriorDaylight(scene, renderer, region = {}) {
  const dome = scene?.getObjectByName?.('swordhaven-sky-dome');
  const sun = scene?.getObjectByName?.('chronicles-campaign-sun');
  const skyColors = dome?.geometry?.getAttribute?.('color');
  if (!dome || !sun?.isDirectionalLight || !skyColors) return null;
  const hemi = scene.children.find((node) => node.isHemisphereLight) || null;
  const backgroundDay = scene.background?.isColor ? scene.background.clone() : null;
  const fogDay = scene.fog?.color?.clone?.() || null;
  const fogNear = scene.fog?.isFog ? scene.fog.near : null;
  const fogFar = scene.fog?.isFog ? scene.fog.far : null;
  const hemiBase = hemi?.intensity ?? 0;
  const sunBase = sun.intensity;
  const exposureDay = Number.isFinite(renderer?.toneMappingExposure)
    ? renderer.toneMappingExposure : null;
  const pos = dome.geometry.getAttribute('position');
  const direction = new THREE.Vector3();
  const sunVector = new THREE.Vector3();
  const color = new THREE.Color();
  const regionalSky = chroniclesTerraDaySky(region);
  const zenithDay = new THREE.Color(regionalSky?.zenith ?? 0x65a6d0);
  const horizonDay = new THREE.Color(regionalSky?.horizon ?? 0xb8dce9);
  const zenithNight = new THREE.Color(0x09152b);
  const horizonNight = new THREE.Color(0x263b56);
  const warm = new THREE.Color(0xffcb97);
  const twilightRose = new THREE.Color(0xf7a39d);
  const twilightAmber = new THREE.Color(0xffbd78);
  const woodlandTwilight = new THREE.Color(0xe6b9a7);
  const blendedHorizon = new THREE.Color();
  const blendedZenith = new THREE.Color();
  const sunColorDay = new THREE.Color(0xffe6ba);
  const woodlandLowSun = new THREE.Color(0xffb36c);
  const moonColor = new THREE.Color(0x92b3d8);
  const nightFog = new THREE.Color(0x1d2b43);
  const weatherSky = new THREE.Color(0x74838e);
  const weatherFog = new THREE.Color(0x75858a);
  const face = new THREE.Quaternion();
  const forward = new THREE.Vector3(0, 0, 1);
  const halo = dome.getObjectByName('swordhaven-sun-halo');
  const disc = dome.getObjectByName('swordhaven-sun-disc');
  const townWindowGlows = scene.getObjectByName('chronicles-town-street-window-night-glow');
  const townLanternGlass = scene.getObjectByName('chronicles-town-wall-lantern-glass');
  const lanternDayIntensity = townLanternGlass?.material?.emissiveIntensity ?? null;
  // Scan once on scene creation, not once per tick. Only authored merchant
  // plaques have torch flames; wild exteriors and dungeons stay untouched.
  const firelitShopSigns = [];
  scene.traverse((object) => {
    if (object.name !== 'swordhaven-shop-nameplate') return;
    const lettering = object.getObjectByName('shop-nameplate-lettering');
    const flames = object.getObjectByName('shop-sign-torch-flames');
    const wash = object.parent?.getObjectByName('shop-sign-torch-wallwash');
    if (lettering?.material?.isMeshStandardMaterial && flames) {
      firelitShopSigns.push({
        lettering, flames, wash,
        // Shopfronts never move: capture their position once, not per frame.
        position: object.getWorldPosition(new THREE.Vector3()),
      });
    }
  });
  const rainPuddles = scene.getObjectByName('chronicles-town-rain-puddles');
  const pavedRoad = rainPuddles ? scene.getObjectByName('chronicles-campaign-road') : null;
  const dryRoadColor = pavedRoad?.material?.color?.clone() || null;
  const dryRoadRoughness = pavedRoad?.material?.roughness ?? 1;
  const dryRoadMetalness = pavedRoad?.material?.metalness ?? 0;
  const dampStone = new THREE.Color(0x88979d);
  // The sprites share one material. React only to saved-world weather changes;
  // never add a cloud animation loop or alter gameplay visibility.
  const cloudMaterial = scene.getObjectByName('swordhaven-cloud-0')
    ?.getObjectByName('cloud-soft-bank')?.material;
  const panorama = dome.getObjectByName('chronicles-sky-cloud-panorama');
  const panoramaMaterial = panorama?.material;
  const highlandMassif = dome.getObjectByName('chronicles-terra-highland-massif')?.material;
  const bannerRidge = dome.getObjectByName('chronicles-banner-distant-ridge')?.material;
  const distantRidge = bannerRidge ?? highlandMassif;
  const ridgeDay = new THREE.Color(highlandMassif ? 0x879dac : 0x9eb8b6);
  const ridgeNight = new THREE.Color(0x202e42);
  // Banner Road's broad meadow exposes far more sky than a town street.
  // Amplify only clear-day clouds there, keeping every other map/weather
  // profile and the existing single panorama material/batch unchanged.
  const bannerRoadSky = region?.mapId === 'banner-road-first-book'
    && region?.regionKind === 'wilderness';
  // A colour attribute on the same sphere provides compass-dependent
  // illumination without another cloud layer, shader hook or draw call.
  const woodlandMist = bannerRoadSky
    ? scene.getObjectByName('chronicles-banner-woodland-mist')?.material : null;
  const mistDay = new THREE.Color(0xb8c6bb);
  const mistNight = new THREE.Color(0x354657);
  const cloudPositions = bannerRoadSky ? panorama?.geometry?.getAttribute('position') : null;
  const cloudColors = cloudPositions
    ? new THREE.Float32BufferAttribute(new Float32Array(cloudPositions.count * 3).fill(1), 3)
    : null;
  const cloudDirection = new THREE.Vector3();
  if (cloudColors) {
    panorama.geometry.setAttribute('color', cloudColors);
    panoramaMaterial.vertexColors = true;
    panoramaMaterial.needsUpdate = true;
  }
  const cloudDay = new THREE.Color(0xc4cdd4);
  const clearCloudLight = new THREE.Color(0xf0f5f6);
  const cloudNight = new THREE.Color(0x3b4a5e);
  const cloudStorm = new THREE.Color(0x7d8993);
  let lastElapsedMinute = null;

  return {
    hasNearbyLitShopTorches(partyPosition, radius = 26) {
      if (!Number.isFinite(partyPosition?.x) || !Number.isFinite(partyPosition?.z)) return false;
      const rangeSq = radius * radius;
      return firelitShopSigns.some(({ flames, position }) =>
        flames.visible
        && (position.x - partyPosition.x) ** 2 + (position.z - partyPosition.z) ** 2 <= rangeSq);
    },
    animateShopTorches(seconds) {
      for (const { flames, wash } of firelitShopSigns) {
        animateSwordhavenShopTorches(flames, wash, seconds);
      }
    },
    sync(worldMinutes) {
      const elapsed = chroniclesWorldMinutes(worldMinutes);
      if (elapsed === lastElapsedMinute) return false;
      lastElapsedMinute = elapsed;
      const profile = chroniclesExteriorDaylightProfile(elapsed);
      const weather = chroniclesRegionalWeatherTransition({ ...region, worldMinutes: elapsed });
      const cloudiness = weather?.clouds ?? 0;
      const fogStrength = weather?.fog ?? 0;
      const { daylight, twilight, sunVisible } = profile;
      const clearDaylight = 1 - THREE.MathUtils.smoothstep(cloudiness, 0.08, 0.48);
      // During a fog-to-clear transition the cloud fraction can clear
      // before the horizon does. Fade only the C3-specific cloud boost.
      const clearBannerSky = clearDaylight
        * (1 - THREE.MathUtils.smoothstep(fogStrength, 0.05, 0.45));
      if (cloudMaterial) {
        // Foreground shelves contribute parallax but no longer dominate
        // the view over the uninterrupted distant cloud panorama.
        // Banner Road now uses the same actual sprite clouds as Swordhaven.
        // Reveal them at clear midday, but preserve overcast/rain/fog/night
        // and every other map's pre-existing weather-dependent strength.
        cloudMaterial.opacity = 0.19 + cloudiness * 0.50
          + (bannerRoadSky ? 0.36 * clearBannerSky * daylight : 0);
        cloudMaterial.color.copy(cloudNight).lerp(cloudDay, daylight)
          .lerp(cloudStorm, cloudiness * 0.62)
          .lerp(clearCloudLight, (bannerRoadSky ? 0.24 * clearBannerSky : 0) * daylight);
      }
      if (panoramaMaterial) {
        // A bright, genuinely clear sky still needs a few readable cloud
        // shapes. Reveal the existing broken silhouettes by daylight only,
        // tapering the boost smoothly before overcast. Never add cloud
        // coverage or amplify rain, fog, twilight darkness or night skies.
        // This is the final frame-visible opacity; a value set while
        // building the sky dome would be overwritten on the first sync.
        // The v122 real framebuffer audit measured 90% of upper-sky
        // pixels changing when this panorama was removed. Keep distant
        // clouds readable, but reduce C3's extra clear-day opacity so the
        // broad veil does not overwhelm the nearer sculpted cloud banks.
        // The base weather/night term and other regions remain unchanged.
        panoramaMaterial.opacity = 0.11 + cloudiness * 0.79
          + (0.24 * clearDaylight + (bannerRoadSky ? 0.32 * clearBannerSky : 0)) * daylight;
        panoramaMaterial.color.copy(cloudNight).lerp(cloudDay, daylight)
          .lerp(cloudStorm, cloudiness * 0.62)
          // The procedural atlas already has broken bright crowns and darker
          // bases. Let sunlight reveal that contrast in sparse clear clouds,
          // instead of washing everything into the sky-blue background.
          .lerp(clearCloudLight, 0.72 * clearDaylight * daylight);
      }
      sunVector.set(profile.sun.x, profile.sun.y, profile.sun.z);
      if (cloudColors) {
        const direct = sunVisible ? daylight * clearDaylight
          * (1 - THREE.MathUtils.smoothstep(fogStrength, 0.05, 0.45)) : 0;
        const lowSun = 1 - THREE.MathUtils.smoothstep(sunVector.y, 0.10, 0.60);
        for (let i = 0; i < cloudPositions.count; i++) {
          cloudDirection.fromBufferAttribute(cloudPositions, i).normalize();
          const facing = THREE.MathUtils.smoothstep(cloudDirection.dot(sunVector), -0.35, 0.75);
          const altitude = THREE.MathUtils.smoothstep(cloudDirection.y, 0.12, 0.35);
          const strength = direct * altitude;
          const dim = strength * (1 - facing) * 0.12;
          const amber = strength * facing * lowSun;
          cloudColors.setXYZ(i, 1 - dim, 1 - dim - amber * 0.10,
            1 - dim - amber * 0.24);
        }
        cloudColors.needsUpdate = true;
      }
      // Never light walls from below. At night, the same shadowless-looking
      // key is a faint, cool lunar fill from above the horizon.
      if (sunVisible) sun.position.copy(sunVector).multiplyScalar(75);
      else sun.position.set(33, 48, 22);
      sun.intensity = sunBase * (0.20 + 0.80 * daylight) * (1 - cloudiness * 0.48);
      sun.color.copy(moonColor).lerp(sunColorDay, daylight);
      if (hemi) {
        hemi.intensity = hemiBase * (0.46 + 0.54 * daylight) * (1 - cloudiness * 0.15);
      }
      if (bannerRoadSky) {
        const balance = chroniclesBannerWoodlandLight(profile, cloudiness, fogStrength);
        sun.intensity *= balance.key;
        sun.color.lerp(woodlandLowSun, balance.warmth);
        if (hemi) hemi.intensity *= balance.fill;
      }
      // Only the authored urban fixtures participate. Dungeons and wild
      // biomes have no such batches, so remain exactly as before.
      if (townWindowGlows) {
        const opacity = (1 - daylight) * 0.82;
        townWindowGlows.material.opacity = opacity;
        townWindowGlows.visible = opacity > 0.01;
      }
      if (lanternDayIntensity !== null) {
        townLanternGlass.material.emissiveIntensity =
          lanternDayIntensity + (1 - daylight) * 1.7;
      }
      const torchlight = 1 - daylight;
      for (const { lettering, flames, wash } of firelitShopSigns) {
        // Painted lettering and a soft, radial masonry wash pick up the
        // sheltered braziers at night. Rain cannot extinguish an awning-
        // protected flame. No timers or additional lights are introduced.
        lettering.material.emissiveIntensity = torchlight * 0.28;
        flames.userData.chroniclesFireStrength = torchlight;
        flames.visible = torchlight > 0.02;
        flames.userData.outerFire.opacity = torchlight * 0.94;
        flames.userData.innerFire.opacity = torchlight * 0.80;
        if (wash) {
          wash.visible = torchlight > 0.02;
          wash.material.opacity = torchlight * 0.56;
        }
      }
      if (rainPuddles && pavedRoad && dryRoadColor) {
        // Wet paving remembers recent rain across the shorter weather
        // blocks. No timers, new lights or persistence migration.
        const wet = chroniclesTownRainWetness({ ...region, worldMinutes: elapsed });
        pavedRoad.material.color.copy(dryRoadColor).lerp(dampStone, wet * 0.58);
        pavedRoad.material.roughness = THREE.MathUtils.lerp(dryRoadRoughness, 0.43, wet);
        pavedRoad.material.metalness = THREE.MathUtils.lerp(dryRoadMetalness, 0.14, wet);
        rainPuddles.material.opacity = wet * 0.76;
        rainPuddles.visible = wet > 0.025;
      }
      if (exposureDay !== null) {
        // Gentle, visible night; never an opaque black viewport.
        renderer.toneMappingExposure = exposureDay * (0.92 + 0.08 * daylight);
      }
      if (backgroundDay) scene.background.copy(backgroundDay).lerp(nightFog, 1 - daylight);
      if (fogDay) scene.fog.color.copy(fogDay).lerp(nightFog, 1 - daylight)
        .lerp(weatherFog, fogStrength * (0.32 + 0.68 * daylight));
      if (fogNear !== null && fogFar !== null) {
        // At most halve draw distance; never hide the next few playable cells.
        scene.fog.near = Math.max(8, fogNear * (1 - fogStrength * 0.55));
        scene.fog.far = Math.max(45, fogFar * (1 - fogStrength * 0.55));
      }
      // The camera-relative sky must NOT enable Three.js distance fog: that
      // would erase every cloud at the same spherical radius. Instead share
      // the actual ground-fog colour, fading distant panorama more than the
      // nearer sprite banks. One material update per Terra minute, no meshes.
      const fogTint = scene.fog?.color?.isColor ? scene.fog.color : null;
      const horizonFog = fogTint ? clamp01(fogStrength * 0.74) : 0;
      if (woodlandMist) {
        woodlandMist.color.copy(mistNight).lerp(mistDay, daylight)
          .lerp(fogTint || blendedHorizon, fogStrength * 0.65);
        // Subtle on clear days, more apparent at twilight and in damp air.
        woodlandMist.opacity = clamp01(0.55 + twilight * 0.16 + fogStrength * 0.29);
      }
      if (horizonFog > 0) {
        if (panoramaMaterial) {
          panoramaMaterial.color.lerp(fogTint, horizonFog * 0.50);
          panoramaMaterial.opacity *= 1 - horizonFog * 0.18;
        }
        if (cloudMaterial) cloudMaterial.color.lerp(fogTint, horizonFog * 0.16);
      }
      blendedHorizon.copy(horizonNight).lerp(horizonDay, daylight)
        .lerp(weatherSky, cloudiness * 0.55);
      blendedZenith.copy(zenithNight).lerp(zenithDay, daylight)
        .lerp(weatherSky, cloudiness * 0.72);
      if (distantRidge) {
        distantRidge.color.copy(ridgeNight).lerp(ridgeDay, daylight)
          .lerp(blendedHorizon, cloudiness * 0.22)
          .lerp(fogTint || blendedHorizon, fogStrength * 0.85);
        // The distant C3 woodland ridge should recede into dense fog,
        // not remain an opaque silhouette merely recoloured to match it.
        // Preserve the clear-day crest and leave other biomes untouched.
        if (bannerRidge && bannerRoadSky) {
          bannerRidge.opacity = 1 - 0.45 * THREE.MathUtils.smoothstep(fogStrength, 0.05, 0.85);
        }
      }
      // Anchor dusk/dawn color to the actual seasonal sun azimuth, not
      // the camera heading. Cloud cover softens the amber/rose twilight.
      const sunHorizontal = Math.hypot(sunVector.x, sunVector.z) || 1;
      // Clear sunsets keep a legible warm horizon; overcast sunsets remain
      // subdued, without changing weather or adding any draw calls.
      const twilightStrength = twilight * (1 - cloudiness * 0.62);
      for (let i = 0; i < pos.count; i += 1) {
        direction.fromBufferAttribute(pos, i).normalize();
        const altitude = THREE.MathUtils.smoothstep(direction.y, -0.08, 0.75);
        const facingSun = Math.max(0,
          (direction.x * sunVector.x + direction.z * sunVector.z) / sunHorizontal);
        const roseBand = 1 - THREE.MathUtils.smoothstep(direction.y, 0.02, 0.64);
        const amberBand = 1 - THREE.MathUtils.smoothstep(direction.y, -0.04, 0.35);
        const glow = Math.pow(Math.max(0, direction.dot(sunVector)), 30) * 0.54;
        color.copy(blendedHorizon).lerp(blendedZenith, altitude);
        if (bannerRoadSky) {
          // Broad, subdued twilight scattering beyond the narrow solar
          // glow. Preserve the blue zenith and keep heavy fog neutral.
          const scattering = twilightStrength * (1 - fogStrength)
            * (0.34 + 0.66 * facingSun) * roseBand * 0.34;
          color.lerp(woodlandTwilight, clamp01(scattering));
        }
        color.lerp(twilightRose,
          clamp01(twilightStrength * Math.pow(facingSun, 3) * roseBand * 0.50));
        color.lerp(twilightAmber,
          clamp01(twilightStrength * Math.pow(facingSun, 7) * amberBand * 0.81));
        // Clear midday haze connects distant vegetation to the sky even
        // without a regional fog event. Leave the zenith, twilight, night
        // and all other maps untouched; no new layer or draw call.
        if (bannerRoadSky && fogTint) {
          const veil = 0.30 * clearBannerSky
            * THREE.MathUtils.smoothstep(daylight, 0.90, 1)
            * (1 - twilight)
            * (1 - THREE.MathUtils.smoothstep(direction.y, 0, 0.36));
          color.lerp(fogTint, veil);
        }
        // Retain the localized solar glow.
        color.lerp(warm, clamp01(glow * daylight));
        // A shallow atmospheric veil connects roof-level distance fog to
        // the cloud mist. Zenith and high cloud silhouettes stay legible.
        if (horizonFog > 0) {
          const lowAltitude = 1 - THREE.MathUtils.smoothstep(direction.y, 0, 0.42);
          color.lerp(fogTint, horizonFog * lowAltitude);
        }
        skyColors.setXYZ(i, color.r, color.g, color.b);
      }
      skyColors.needsUpdate = true;
      face.setFromUnitVectors(forward, sunVector);
      for (const ornament of [disc, halo]) {
        if (!ornament) continue;
        ornament.visible = sunVisible && cloudiness < 0.8;
        ornament.quaternion.copy(face);
        ornament.position.copy(sunVector).multiplyScalar(
          ornament === disc ? 57.5 : 59,
        );
      }
      return true;
    },
  };
}
