import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync('frontend/smoke/public-staging.mjs', 'utf8');
test('public browser smoke uses real dedicated staging origins and validates published SHA', () => {
  for (const marker of [
    'https://staging.chronicles.shadowops.dpdns.org',
    'https://chronicles-api-staging.shadowops.dpdns.org/api',
    'CHRONICLES_SOURCE_SHA', "assert.equal(published.build, expectedSha",
    'CHRONICLES_STAGING_INVITE_CODE', "getByRole('button', { name: 'Entrar'",
    'width: 390', 'width: 1280',
  ]) assert.ok(source.includes(marker), marker);
});
test('throwaway user always deleted; explicit reload cancellation and new-SHA deferral preserve the game', () => {
  assert.ok(source.includes('finally {'));
  assert.ok(source.includes("'/auth/delete-account'"));
  assert.ok(source.includes("name: 'Recargar'"));
  assert.ok(source.includes("confirmation?.type, 'confirm'"));
  assert.ok(source.includes('await dialog.dismiss()'));
  assert.ok(source.includes("assert.equal(navigated, false"));
  assert.ok(source.includes('incomingBuild = simulatedBuilds[1]'));
  assert.ok(source.includes('CHRONICLES_PUBLIC_RELEASE_CANCEL_AND_NEW_SHA_OK'));
  assert.ok(source.includes("name: 'Después'"));
  assert.ok(source.includes('CHRONICLES_PUBLIC_BROWSER_OK'));
});

test('only ShadowOps IdP token handoff is stubbed; real Chronicles API is untouched', () => {
  const route = 'https://chess-studio-api-staging.shadowops.dpdns.org/api/**';
  const identity = readFileSync('frontend/src/shadowopsIdentity.js', 'utf8');
  const journey = readFileSync('frontend/smoke/public-staging-journey.mjs', 'utf8');
  assert.ok(identity.includes(route.slice(0, -7)));
  assert.ok(source.includes(route));
  assert.ok(journey.includes(route));
  assert.ok(!source.includes('api-staging.chess-studio.shadowops.dpdns.org/api/**'));
  assert.ok(!journey.includes('api-staging.chess-studio.shadowops.dpdns.org/api/**'));
  assert.ok(source.includes("url.pathname === '/api/identity/session'"));
  assert.ok(source.includes("url.pathname === '/api/identity/token'"));
  assert.ok(source.includes("url.pathname === '/api/auth/login'"));
  assert.ok(source.includes("await fetch(api + '/auth/register'"));
  assert.ok(!source.includes("page.route('https://chronicles-api-staging"));
});

test('public smoke enters a real party-choice screen and accepts the two legitimate CTAs', () => {
  for (const marker of [
    '[data-chronicles-character-setup="choice"]',
    'Empezar con este grupo', 'Continuar con mi compañía',
    'CHRONICLES_PUBLIC_SETUP_UNAVAILABLE',
    'chronicles-public-setup-failed-',
  ]) assert.ok(source.includes(marker), marker);
  assert.ok(source.includes("throw error;"), 'missing setup must still fail the release gate');
});

test('each viewport uses an independent real account and always cleans it up', () => {
  const loop = source.indexOf('for (const viewport of [');
  const register = source.indexOf("const registration = await fetch(api + '/auth/register'");
  const cleanup = source.indexOf("const removed = await fetch(api + '/auth/delete-account'");
  const loopEnd = source.indexOf('  }\n} finally {\n  await browser?.close();');
  assert.ok(loop > 0 && register > loop && cleanup > register && cleanup < loopEnd,
    'register and delete-account must belong to each viewport, not the whole browser run');
  assert.ok(source.includes('public-staging-journey.mjs'), 'cross-device tests stay independent');
  assert.ok(source.includes('await ctx?.close()'));
});

test('first-steps public smoke selects only the visible guide and catches duplicate visible onboarding', () => {
  assert.ok(source.includes("world.locator('[data-chronicles-first-steps]:visible')"));
  assert.ok(source.includes('const visibleFirstSteps = await firstSteps.count();'));
  assert.ok(source.includes('if (visibleFirstSteps > 1)'));
  assert.ok(source.includes('chronicles-public-first-steps-duplicate-'));
  assert.ok(source.includes('if (visibleFirstSteps === 1)'));
  assert.ok(source.includes("firstSteps.getByRole('button', { name: 'Entendido' }).click()"));
  assert.ok(!source.includes("world.locator('[data-chronicles-first-steps]');"),
    'unscoped locator makes isVisible strict on retained hidden guides');
});

test('duplicate visible guides emit structural census but never bypass release verification', () => {
  assert.ok(source.includes('CHRONICLES_FIRST_STEPS_DOM_CENSUS'));
  assert.ok(source.includes("document.querySelectorAll('[data-chronicles-first-steps]')"));
  assert.ok(source.includes("document.querySelectorAll('[data-chronicles=\"true\"]')"));
  assert.ok(source.includes('rootIndex: roots.indexOf'));
  assert.ok(source.includes('hitOwnGuide'));
  assert.ok(source.includes('throw new Error(`Multiple visible Matthias guides:'));
  assert.ok(!source.includes('console.error(\'CHRONICLES_FIRST_STEPS_DOM_CENSUS\', JSON.stringify(nodes)'),
    'do not dump user DOM or account details');
});

test('duplicate guides distinguish React-owned and orphan DOM nodes without logging props', () => {
  for (const marker of ['__reactFiber$', 'reactFiberAttached', 'reactFiberHostMatches',
    'reactParentMatchesDom', 'reactFiberTypes', 'domSiblingIndex']) {
    assert.ok(source.includes(marker), marker);
  }
  assert.ok(source.includes('if (visibleFirstSteps > 1)'),
    'real overlapping guides must still fail the staging release');
  assert.ok(!source.includes('JSON.stringify(fiber)'),
    'never serialize component props, local state or tokens');
});

test('public folio smoke keeps first-touch selection and delayed second touch real', () => {
  // The public browser must use actual touch events; a direct click or
  // programmatic dialog open would hide the original 600 ms mobile failure.
  const portraits = source.slice(source.indexOf('const partyPortraits ='), source.indexOf('const heroFolio ='));
  const taps = [...portraits.matchAll(/await partyPortraits\.first\(\)\.tap\(\);/g)]
    .map(match => match.index);
  assert.equal(taps.length, 2, 'touch must select then open the same real portrait');
  const delay = portraits.indexOf('await page.waitForTimeout(800)');
  assert.ok(taps[0] < delay && delay < taps[1],
    'the second real touch must survive a deliberate delay beyond the old 600 ms cutoff');
  assert.ok(portraits.includes("getAttribute('aria-pressed')"),
    'first touch must visibly select the intended portrait');
  assert.ok(portraits.includes('await partyPortraits.first().dblclick();'),
    'desktop still opens with an actual double click');
  assert.ok(!portraits.includes('await partyPortraits.first().click();'),
    'single click only selects the hero and must not open the folio');
});

test('save, reload and resume compare the visible hero name rather than the PV-bearing aria-label', () => {
  assert.ok(source.includes("const firstHeroName = (await partyPortraits.nth(0).locator('strong').innerText()).trim();"));
  assert.ok(source.includes("const resumedFirstName = (await partyPortraits.first().locator('strong').innerText()).trim();"));
  const resumed = source.slice(source.indexOf('const resumedFirstName ='), source.indexOf('assert.equal(resumedFirstName'));
  assert.ok(!resumed.includes("getAttribute('aria-label')"), 'live PV must not enter the saved hero identity comparison');
  assert.ok(source.includes('The same lead hero must survive server save, exit, F5 and resume'));
});

test('release deferral respects a native mobile orientation relock without forced input', () => {
  const section = source.slice(source.indexOf('async function postponeRelease()'), source.indexOf('page.off(\'framenavigated\''));
  assert.ok(section.includes("later.click({ trial: true, timeout: 2_000 })"));
  assert.ok(section.includes("if (!(await relock.isVisible())) throw error"));
  assert.ok(section.includes("name: 'Seguir en vertical' }).tap()"));
  assert.ok(section.includes("relock.waitFor({ state: 'hidden'"));
  assert.ok(section.includes("await later.tap("));
  assert.equal((section.match(/await postponeRelease\(\);/g) || []).length, 2);
  assert.ok(!section.includes('force: true'));
});
