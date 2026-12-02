// Comparable screenshots across Terra biomes from the real MM3 world camera, including
// C3 Banner Road's authored forest approach and real landscape WebGL evidence.
import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import { chromium } from 'playwright';

const url = process.argv[2] || 'http://localhost:4174/smoke/terra-landscape-pov.html';
const browser = await chromium.launch({
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const extraBiomes = {
    'terra-a2': { biome: 'coast', parts: ['dune', 'boulderDark', 'reed'] },
    'terra-d5': { biome: 'marsh', parts: ['pool', 'deadTrunk', 'reed', 'bush'] },
    'terra-f4': { biome: 'ash', parts: ['basalt', 'boulderDark', 'emberRock'] },
  };
  for (const mapId of ['terra-e2', 'terra-c4', 'banner-road-first-book', ...Object.keys(extraBiomes)]) {
    const captures = [];
    for (const [width, height, coarse] of [[390, 844, true], [1280, 800, false]]) {
      const context = await browser.newContext({
        viewport: { width, height }, deviceScaleFactor: 1,
        reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      try {
        await page.goto(url + '?map=' + mapId + '&coarse=' + (coarse ? '1' : '0'),
          { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => document.body.dataset.sceneReady === 'true'
          || Boolean(document.body.dataset.sceneError), null, { timeout: 30000 });
        const state = await page.evaluate(() => ({
          ...document.body.dataset,
          width: document.querySelector('#stage')?.width,
          height: document.querySelector('#stage')?.height,
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
        }));
        // Keep the actual failing frame if a visual/geometry contract trips.
        const filename = 'smoke-terra-landscape-' + mapId + '-' + width + '.png';
        await page.screenshot({ path: filename });
        assert.equal(state.sceneError, undefined, JSON.stringify(state));
        assert.deepEqual(errors, [], 'No real renderer JS errors in ' + mapId);
        assert.deepEqual(JSON.parse(state.shaderErrors), [],
          'No WebGL shader compile/link errors in ' + mapId + ' at ' + width + 'px');
        assert.equal(state.sceneReady, 'true');
        assert.equal(state.mapId, mapId);
        assert.equal(state.cameraCell, mapId === 'terra-c4' ? '7,5'
          : mapId === 'banner-road-first-book' ? '10,13' : '10,7');
        assert.equal(state.coarsePointer, String(coarse));
        assert.equal(state.biome, extraBiomes[mapId]?.biome ?? (mapId === 'terra-e2' ? 'hills' : 'plains'));
        if (mapId === 'banner-road-first-book') {
          assert.equal(Number(state.cameraYaw), 0,
            'C3 camera must look north from the actual south approach');
        }
        assert.equal(state.overflow, false);
        assert.equal(state.width, width);
        assert.equal(state.height, height);
        assert.equal(state.realGround, 'true');
        assert.equal(state.realScenery, 'true');
        assert.equal(state.skyPresent, 'true');
        assert.ok(Math.abs(Number(state.cameraPitch)) < 0.00001,
          'Real MM3 first-person view must be level, without a photo-only camera tilt');
        assert.ok(Number(state.batchCount) > 2 && Number(state.batchCount) < 45,
          'Terrain dressing must remain bounded in shared InstancedMesh batches');
        assert.ok(Number(state.drawCalls) > 0 && Number(state.drawCalls) < 160,
          'Real frame must render without an explosion of draw calls');
        assert.ok(Number(state.pixelVariants) > 20, 'Actual WebGL frame cannot be blank');
        // Dense, exact per-pixel WebGL comparison: a 9px raster sample
        // systematically missed the tiny silhouettes of mobile meadow herbs.
        // This still fails if disabling the actual species leaves the frame
        // unchanged; it does not merely assert that meshes were constructed.
        console.log('CHRONICLES_TERRA_PIXEL_EVIDENCE map=' + mapId
          + ' width=' + width + ' changed=' + state.targetChangedSamples
          + ' meanRgbDifference=' + state.targetPixelDifference);
        assert.ok(Number(state.targetChangedSamples) > 30
          && Number(state.targetPixelDifference) > 5,
        'Disabling real landscape species must change >30 actual pixels with meaningful color contrast: '
          + JSON.stringify(state));
        assert.ok((await stat(filename)).size > 20000,
          'Full first-person landscape screenshot must contain a real rendered image');
        if (mapId === 'terra-c4' && coarse) {
          // #1438 verified only 98 changed grass/flower pixels at 390px.
          // Require a meaningful, genuine mobile foreground improvement,
          // with the same strict real framebuffer evidence as before.
          // v48 reached 540 changed pixels (98 before v48). The added
          // grass drifts and shallow, real 3D microrelief must push the
          // independently measured live framebuffer well beyond that.
          assert.ok(Number(state.microreliefCount) > 8,
            '390px meadow must contain real shared ankle-high relief instances');
          assert.ok(Number(state.targetChangedSamples) > 850,
            '390px meadow foreground must exceed the prior 540-pixel real WebGL baseline');
        }
        if (mapId === 'banner-road-first-book') {
          const roadPixels = Number(state.roadVisiblePixels);
          console.log('CHRONICLES_C3_ROAD_PIXEL_EVIDENCE width=' + width + ' changed=' + roadPixels);
          assert.ok(roadPixels > width * height * 0.005,
            'C3 dirt must visibly contribute >0.5% of the real framebuffer: ' + JSON.stringify(state));
          assert.ok(Number(state.bushCount) > 10,
            'Real C3 woodland approach must include original batched shrubs');
          assert.ok(Number(state.crownCount) > 10,
            'C3 approach must preserve existing forest canopy batches');
          assert.ok(Number(state.herbCount) > 0,
            'C3 approach needs real low ground vegetation');
          // Reuse the canonical live scene/context. The noon screenshot
          // already exists; only three additional captures per viewport.
          // #1745 Chromium baseline: at most 27 mobile / 36 desktop
          // draw calls in all four solar phases and all cardinal views.
          // Keep headroom for meaningful art improvements, but catch
          // runaway batches well before the generic 160-call ceiling.
          const c3DrawBudget = coarse ? 48 : 64;
          const audit = {};
          for (const phase of ['noon', 'dawn', 'dusk', 'night']) {
            const frame = await page.evaluate(phase => window.chroniclesSmokeSolarFrame(phase), phase);
            if (phase !== 'noon') await page.screenshot({
              path: 'smoke-terra-landscape-' + mapId + '-' + width + '-' + phase + '.png',
            });
            audit[phase] = frame;
            console.log('CHRONICLES_C3_SOLAR_AUDIT width=' + width + ' ' + JSON.stringify(frame));
            assert.deepEqual(frame.shaderErrors, [], phase + ' must compile all shaders');
            assert.equal(frame.cameraCell, state.cameraCell);
            assert.equal(frame.yaw, Number(state.cameraYaw));
            assert.ok(Math.abs(frame.pitch) < 0.00001);
            assert.ok(frame.palette > 20 && frame.meanLuma > 4 && frame.groundLuma > 3,
              phase + ' must render a legible, nonblank scene');
            assert.ok(frame.drawCalls > 0 && frame.drawCalls <= c3DrawBudget,
              phase + ' C3 draw-call budget exceeded: ' + frame.drawCalls);
            if (phase !== 'noon') assert.ok(frame.changedFraction > 0.02,
              phase + ' must visibly differ from noon');
          }
          assert.ok(audit.noon.daylight > audit.dawn.daylight);
          assert.ok(audit.noon.daylight > audit.dusk.daylight);
          assert.equal(audit.night.daylight, 0);
          assert.ok(audit.night.meanLuma < audit.noon.meanLuma);
          // #1745 measured night ground luma 21.50 / 21.24. Guard
          // against near-black terrain while retaining a generous margin.
          assert.ok(audit.night.meanLuma >= 20 && audit.night.groundLuma >= 10,
            'C3 night terrain must remain readable: ' + JSON.stringify(audit.night));
          const restored = await page.evaluate(() => window.chroniclesSmokeSolarFrame('noon'));
          assert.ok(Math.abs(restored.meanLuma - audit.noon.meanLuma) < 0.1,
            'Restoring the same world minute must restore the rendered lighting');
          if (!coarse) {
            // Three extra diagnostic images, desktop only, in the already
            // running canonical context. The normal noon frame is retained.
            try {
              for (const mode of ['no-panorama', 'no-banks', 'no-clouds']) {
                const frame = await page.evaluate(mode => window.chroniclesSmokeCloudLayer(mode), mode);
                console.log('CHRONICLES_C3_CLOUD_LAYER ' + JSON.stringify(frame));
                assert.deepEqual(frame.shaderErrors, []);
                assert.equal(frame.panoramaVisible, mode === 'no-banks');
                assert.equal(frame.visibleBanks, mode === 'no-panorama' ? 8 : 0);
                // #1753 green Chromium: 86.9% panorama, 13.3% banks,
                // 90.4% combined changed upper-third pixels. A visible
                // object alone is not evidence that it contributes pixels.
                const minimumCloudContribution = {
                  'no-panorama': 0.25, 'no-banks': 0.035, 'no-clouds': 0.30,
                };
                assert.ok(frame.changedFraction >= minimumCloudContribution[mode],
                  mode + ' must contribute visible sky pixels: ' + JSON.stringify(frame));
                await page.screenshot({
                  path: 'smoke-terra-landscape-' + mapId + '-' + width + '-' + mode + '.png',
                });
              }
            } finally {
              const frame = await page.evaluate(() => window.chroniclesSmokeCloudLayer('all'));
              assert.equal(frame.panoramaVisible, true);
              assert.equal(frame.visibleBanks, 8);
              assert.ok(frame.changedFraction < 0.001,
                'Cloud layer diagnostics must restore the original real noon frame');
              assert.deepEqual(frame.shaderErrors, []);
            }
          }
          // Capture dense daytime fog in the same scene before moving to
          // spawn. Restore the clear frame even if the new audit fails.
          try {
            const fog = await page.evaluate(() => window.chroniclesSmokeSolarFrame('fog'));
            const file = 'smoke-terra-landscape-' + mapId + '-' + width + '-fog.png';
            await page.screenshot({ path: file });
            console.log('CHRONICLES_C3_FOG_AUDIT width=' + width + ' ' + JSON.stringify(fog));
            assert.deepEqual(fog.shaderErrors, []);
            assert.equal(fog.cameraCell, state.cameraCell);
            assert.equal(fog.yaw, Number(state.cameraYaw));
            assert.equal(fog.pitch, audit.noon.pitch);
            assert.ok(fog.daylight >= 0.99 && fog.fog >= 0.70);
            assert.ok(fog.ridgeOpacity >= 0.55 - 1e-6 && fog.ridgeOpacity < 0.70,
              'Distant ridge must recede into real dense fog');
            assert.ok(fog.changedFraction > 0.02 && fog.palette > 20);
            // #1753 fog ground luma 62.43/64.75; keep a generous
            // readability margin and the existing per-device C3 budget.
            assert.ok(fog.meanLuma >= 35 && fog.groundLuma >= 20,
              'Dense fog must preserve readable terrain: ' + JSON.stringify(fog));
            assert.ok(fog.drawCalls > 0 && fog.drawCalls <= c3DrawBudget,
              'C3 fog draw-call budget exceeded: ' + fog.drawCalls);
            assert.ok((await stat(file)).size > 20000);
          } finally {
            const clear = await page.evaluate(() => window.chroniclesSmokeSolarFrame('noon'));
            assert.equal(clear.ridgeOpacity, 1);
            assert.ok(Math.abs(clear.meanLuma - audit.noon.meanLuma) < 0.1,
              'Dense fog audit must restore the original clear frame');
          }
          const spawn = await page.evaluate(() => window.chroniclesSmokeSpawnAudit());
          const spawnFile = 'smoke-terra-landscape-' + mapId + '-' + width + '-spawn.png';
          await page.screenshot({ path: spawnFile });
          console.log('CHRONICLES_C3_SPAWN_AUDIT width=' + width + ' ' + JSON.stringify(spawn));
          assert.deepEqual(spawn.shaderErrors, []);
          assert.equal(spawn.cell, '10,7');
          assert.equal(spawn.yaw, 0);
          assert.equal(spawn.pitch, 0);
          assert.equal(spawn.eyeHeight, 1.62);
          assert.ok(spawn.drawCalls > 0 && spawn.drawCalls <= c3DrawBudget,
            'C3 spawn draw-call budget exceeded: ' + spawn.drawCalls);
          assert.ok(spawn.restoredChangedFraction < 0.001, 'Spawn audit must restore the original framebuffer');
          assert.ok((await stat(spawnFile)).size > 20000);
          // #1669 real spawn baseline (390 / 1280):
          // tower 17037 / 14562, standards 7138 / 8048, earth banks
          // 1126 / 7104, old wall 0 / 18553. Keep a conservative margin
          // below the measured contribution to tolerate art/driver changes.
          const minimum = {
            'chronicles-terra-bannerWatchtower': coarse ? 4000 : 3500,
            'chronicles-terra-bannerGatewayStandard': coarse ? 1700 : 1900,
            'chronicles-banner-earth-banks': coarse ? 250 : 1700,
            'chronicles-terra-bannerOldWall': coarse ? 0 : 4500,
            // #1738 green Chromium baseline: 25,701 mobile / 19,507 desktop.
            // Protect the landmark against complete occlusion or accidental
            // removal with conservative margins for subsequent art changes.
            'chronicles-banner-swordhaven-skyline': coarse ? 6000 : 4500,
          };
          for (const [name, pixels] of Object.entries(minimum)) {
            const measured = spawn.evidence[name];
            assert.ok(measured?.present, name + ' must remain in the real C3 scene');
            assert.ok(measured.pixels >= pixels,
              name + ' spawn contribution fell below ' + pixels + ' pixels: ' + JSON.stringify(measured));
          }
          // North is already captured above. Add the other cardinal
          // observations on this same page, then restore north and prove
          // the diagnostic did not mutate the real scene.
          const facings = [];
          const cardinalStreaks = [];
          for (const [direction, name] of [[0, 'north'], [1, 'east'], [2, 'south'], [3, 'west']]) {
            const frame = await page.evaluate(d => window.chroniclesSmokeSpawnFacing(d), direction);
            assert.equal(frame.cell, spawn.cell);
            assert.equal(frame.yaw, direction === 0 ? 0 : -direction * Math.PI / 2);
            assert.equal(frame.pitch, spawn.pitch);
            assert.equal(frame.eyeHeight, spawn.eyeHeight);
            assert.equal(frame.minute, spawn.minute);
            assert.deepEqual(frame.shaderErrors, []);
            assert.ok(frame.drawCalls > 0 && frame.drawCalls <= c3DrawBudget,
              name + ' C3 spawn draw-call budget exceeded: ' + frame.drawCalls);
            assert.ok(frame.palette > 20, name + ' spawn framebuffer must not be blank');
            if (direction !== 0) {
              const file = 'smoke-terra-landscape-' + mapId + '-' + width + '-spawn-' + name + '.png';
              await page.screenshot({ path: file });
              assert.ok((await stat(file)).size > 20000);
            }
            console.log('CHRONICLES_C3_CARDINAL_VIEW width=' + width + ' direction=' + name
              + ' calls=' + frame.drawCalls + ' colors=' + frame.palette);
            facings.push(frame.samples);
            cardinalStreaks.push(frame.streaks);
            console.log('CHRONICLES_C3_STREAKS direction=' + name + ' ' + JSON.stringify(frame.streaks));
          }
          // Compare coarse framebuffer samples, not screenshots by name:
          // different headings must actually show different scenery.
          const changedFraction = (a, b) => a.filter((v, i) => {
            const w = b[i];
            return Math.abs((v >> 16) - (w >> 16))
              + Math.abs(((v >> 8) & 255) - ((w >> 8) & 255))
              + Math.abs((v & 255) - (w & 255)) > 12;
          }).length / a.length;
          for (let i = 0; i < facings.length; i++) {
            for (let j = i + 1; j < facings.length; j++) {
              assert.ok(changedFraction(facings[i], facings[j]) > 0.05,
                'Distinct cardinal headings must show distinct landscape pixels');
            }
          }
          // Keep the existing thresholds and all eight cardinal captures.
          // Only repeat five isolation renders when a real streak gate fails,
          // or when explicitly requested for investigation on desktop.
          const headings = ['north', 'east', 'south', 'west'];
          const streakThreshold = direction => coarse ? 0.10 : direction === 0 ? 0.35 : 0.15;
          const validStreaks = (strips, threshold) => Array.isArray(strips) && strips.length === 2
            && strips.every(value => Number.isFinite(value) && value >= 0 && value < threshold);
          const failingHeading = cardinalStreaks.findIndex((strips, direction) =>
            !validStreaks(strips, streakThreshold(direction)));
          const forced = !coarse && process.env.CHRONICLES_TERRAIN_ISOLATION === '1';
          if (failingHeading !== -1 || forced) {
            const direction = failingHeading === -1 ? 3 : failingHeading;
            const name = headings[direction];
            try {
              for (const mode of ['without-scenery', 'without-shoulders',
                'without-terrain', 'without-meadow-warp', 'isotropic-meadow']) {
                const frame = await page.evaluate(({ mode, direction }) =>
                  window.chroniclesSmokeSpawnIsolation(mode, direction), { mode, direction });
                assert.deepEqual(frame.shaderErrors, []);
                const file = 'smoke-terra-landscape-' + mapId + '-' + width
                  + '-spawn-' + name + '-' + mode + '.png';
                await page.screenshot({ path: file });
                assert.ok((await stat(file)).size > 20000);
                console.log('CHRONICLES_C3_ISOLATION width=' + width + ' direction=' + name
                  + ' mode=' + mode + ' changed=' + changedFraction(facings[direction], frame.samples));
              }
            } finally {
              const baseline = await page.evaluate(d => window.chroniclesSmokeSpawnIsolation('baseline', d), direction);
              assert.ok(changedFraction(facings[direction], baseline.samples) < 0.01,
                'Isolation diagnostics must restore the original framebuffer');
              assert.deepEqual(baseline.shaderErrors, []);
            }
          }
          const restoredNorth = await page.evaluate(() => window.chroniclesSmokeSpawnFacing(0));
          assert.ok(changedFraction(facings[0], restoredNorth.samples) < 0.01,
            'Cardinal audit must restore the north framebuffer');
          assert.deepEqual(restoredNorth.shaderErrors, []);
          // #1707 accepted baseline: mobile <=0.009 in all directions,
          // desktop east/south/west zero, north left 0.304.
          for (const [direction, name] of headings.entries()) {
            const threshold = streakThreshold(direction);
            const strips = cardinalStreaks[direction];
            assert.ok(validStreaks(strips, threshold),
              'Terrain streak regression width=' + width + ' direction=' + name
              + ' threshold=' + threshold + ' measured=' + JSON.stringify(strips));
          }
          assert.deepEqual(errors, [], 'No browser errors during solar/cardinal audit');
        } else if (mapId === 'terra-e2') {
          assert.ok(Number(state.cragCount) > 0, 'Real blocked ridges must render');
          assert.ok(Number(state.pebbleCount) > 10, 'Walkable foothills need scree');
          assert.ok(Number(state.tuftCount) > 10, 'Walkable foothills need short grasses');
        } else if (extraBiomes[mapId]) {
          const counts = JSON.parse(state.targetCounts);
          for (const part of extraBiomes[mapId].parts) {
            assert.ok(Number(counts[part]) > 0, mapId + ' missing real batch ' + part);
          }
          console.log('CHRONICLES_TERRA_BIOME_AUDIT map=' + mapId
            + ' width=' + width + ' counts=' + JSON.stringify(counts));
        } else {
          assert.ok(Number(state.tuftCount) > 10, 'Real meadows need low grasses');
          assert.ok(Number(state.flowerCount) > 0, 'Real meadows need wildflowers');
          assert.ok(Number(state.herbCount) > 0, 'Real forest-edge habitats need low herbs');
        }
        captures.push(state);
        console.log('CHRONICLES_TERRA_POV_OK map=' + mapId
          + ' width=' + width + ' eye=' + state.cameraCell
          + ' yaw=' + state.cameraYaw
          + ' batches=' + state.batchCount
          + ' calls=' + state.drawCalls
          + ' changed=' + state.targetChangedSamples
          + ' diff=' + state.targetPixelDifference
          + ' file=' + filename);
      } finally {
        await context.close();
      }
    }
    if (!extraBiomes[mapId]) {
      assert.ok(Number(captures[0].tuftCount) <= Number(captures[1].tuftCount),
        'Touch grass budget cannot exceed desktop grass budget');
    }
    if (mapId === 'terra-e2') {
      assert.ok(Number(captures[0].pebbleCount) <= Number(captures[1].pebbleCount),
        'Touch scree budget cannot exceed desktop scree budget');
    }
  }
} finally {
  await browser.close();
}
