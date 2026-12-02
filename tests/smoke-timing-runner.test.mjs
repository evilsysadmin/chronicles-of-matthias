import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const runner = fileURLToPath(new URL('../frontend/smoke/run-timed.mjs', import.meta.url));
const workflow = readFileSync(new URL('../.github/workflows/react-frontend.yml', import.meta.url), 'utf8');

test('all 34 real Chromium fixtures stay sequential and measured', () => {
  const scripts = [...workflow.matchAll(/^          node smoke\/run-timed\.mjs smoke\/([a-z0-9-]+\.mjs) http:\/\/localhost:\d+\//gm)]
    .map((x) => x[1]);
  assert.equal(scripts.length, 34, 'a missing smoke fixture must not silently shorten CI');
  assert.equal(new Set(scripts).size, 34);
  for (const expected of [
    'mount.mjs', 'media-cutover.mjs', 'character-sheet-desktop.mjs', 'grimoire-touch.mjs', 'spell-target-banner.mjs', 'initiative-legibility.mjs',
    'folio-mobile.mjs', 'chronicles-audio-login.mjs', 'world-info.mjs', 'notice-board.mjs', 'precipitation.mjs', 'wind-debris.mjs', 'banner-road-exterior.mjs', 'terra-landscape-pov.mjs', 'terra-landscape-flank-pov.mjs', 'terra-authored-ruins-pov.mjs', 'terra-heath-pov.mjs', 'shop-room.mjs', 'audience-room.mjs', 'interior-art-gate.mjs', 'inn-room.mjs', 'provisions-room.mjs', 'journal-book.mjs',
    'loader.mjs', 'character-setup.mjs', 'save-menu.mjs', 'first-hour-contact.mjs',
    'adventure-menu-shortcuts.mjs', 'party-avatar-interaction.mjs', 'rear-melee-contact.mjs', 'party-bark.mjs', 'party-hud-stability.mjs', 'area-transition-choice.mjs',
    'swordhaven-streets.mjs',
  ]) {
    assert.ok(scripts.includes(expected), expected);
  }
  assert.doesNotMatch(workflow, /^          node smoke\/(?!run-timed\.mjs)/m);
});

test('PR Terra evidence is uploaded once while manual and failed-main diagnostics stay complete', () => {
  const dedicated = workflow.slice(workflow.indexOf('name: chronicles-terra-landscape-pov'), workflow.indexOf('name: chronicles-mount-smoke'));
  assert.match(dedicated, /path: frontend\/smoke-terra-landscape-\*\.png/);
  const mount = workflow.slice(workflow.indexOf('name: chronicles-mount-smoke'), workflow.indexOf('name: chronicles-frontend-dist'));
  assert.match(mount, /frontend\/smoke-\*\.png/);
  assert.ok(mount.includes("github.event_name == 'pull_request' && '!frontend/smoke-terra-landscape-*.png' || ''"));
});

test('timing wrapper retains real exit codes, passed args and a single summary header', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'chronicles-smoke-timings-'));
  try {
    const success = join(tmp, 'passing.mjs');
    const failing = join(tmp, 'failing.mjs');
    const summary = join(tmp, 'summary.md');
    writeFileSync(success, 'if (process.argv[2] !== "EXPECTED") process.exit(4); console.log("REAL_FIXTURE_PASSED");\n');
    writeFileSync(failing, 'console.error("REAL_FIXTURE_FAILED"); process.exit(17);\n');

    const run = (target, ...args) => spawnSync(process.execPath, [runner, target, ...args], {
      env: { ...process.env, GITHUB_STEP_SUMMARY: summary },
      encoding: 'utf8',
      timeout: 10_000,
    });
    const ok = run(success, 'EXPECTED');
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /REAL_FIXTURE_PASSED/);
    assert.match(ok.stdout, /CHRONICLES_SMOKE_TIME fixture=passing\.mjs seconds=[0-9.]+ status=PASS/);

    const bad = run(failing);
    assert.equal(bad.status, 17, bad.stderr);
    assert.match(bad.stderr, /REAL_FIXTURE_FAILED/);
    assert.match(bad.stderr, /Chronicles Chromium smoke failed/);
    assert.match(bad.stdout, /CHRONICLES_SMOKE_TIME fixture=failing\.mjs seconds=[0-9.]+ status=FAIL/);

    const report = readFileSync(summary, 'utf8');
    assert.equal(report.match(/## Chronicles Chromium smoke timings/g)?.length, 1);
    assert.match(report, /\| passing\.mjs \| [0-9.]+ \| PASS \|/);
    assert.match(report, /\| failing\.mjs \| [0-9.]+ \| FAIL \|/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('wrapper rejects invalid or missing fixture entrypoints without false success', () => {
  for (const args of [[], ['not-a-module'], ['missing.mjs']]) {
    const run = spawnSync(process.execPath, [runner, ...args], { encoding: 'utf8', timeout: 10_000 });
    assert.notEqual(run.status, 0);
    assert.doesNotMatch(run.stdout, /status=PASS/);
  }
});
test('CI reuses only the earlier dedicated Banner Road capture; standalone retains both widths', () => {
  const dedicated = readFileSync(new URL('../frontend/smoke/banner-road-exterior.mjs', import.meta.url), 'utf8');
  const town = readFileSync(new URL('../frontend/smoke/swordhaven-streets.mjs', import.meta.url), 'utf8');
  const flag = workflow.indexOf('export CHRONICLES_REUSE_BANNER_EVIDENCE=1');
  const first = workflow.indexOf('node smoke/run-timed.mjs smoke/banner-road-exterior.mjs');
  const second = workflow.indexOf('node smoke/run-timed.mjs smoke/swordhaven-streets.mjs');
  assert.ok(flag >= 0 && flag < first && first < second);
  assert.match(dedicated, /copyFile\(filename, 'smoke-banner-road-approach-' \+ width \+ '\.png'\)/);
  assert.ok(dedicated.includes('Number(state.bushCount) > 10'));
  assert.ok(dedicated.includes('Number(state.canopyTints) > 2'));
  assert.ok(town.includes("process.env.CHRONICLES_REUSE_BANNER_EVIDENCE === '1' ? [] : [390, 1280]"));
});

test('Swordhaven row readbacks retain all original 63 RGB sample points', async () => {
  const { sampleSwordhavenFramebuffer } = await import('../frontend/smoke/swordhaven-framebuffer.mjs');
  for (const [width, height] of [[360, 800], [390, 844], [430, 932], [1280, 800]]) {
    const pixel = (x, y) => [x % 251, y % 253, (x + y) % 255, 255];
    const expected = new Set();
    for (let row = 1; row <= 7; row++) {
      for (let col = 1; col <= 9; col++) {
        expected.add(pixel(Math.floor(width * col / 10), Math.floor(height * row / 8)).slice(0, 3).join(','));
      }
    }
    const calls = [];
    const gl = {
      drawingBufferWidth: width, drawingBufferHeight: height,
      RGBA: 0x1908, UNSIGNED_BYTE: 0x1401,
      readPixels(x, y, w, h, format, type, output) {
        calls.push([x, y, w, h, format, type]);
        assert.equal(h, 1);
        for (let i = 0; i < w; i++) output.set(pixel(x + i, y), i * 4);
      },
    };
    assert.deepEqual(sampleSwordhavenFramebuffer(gl), expected);
    assert.deepEqual(calls, Array.from({ length: 7 }, (_, i) =>
      [0, Math.floor(height * (i + 1) / 8), width, 1, gl.RGBA, gl.UNSIGNED_BYTE]));
  }
});
