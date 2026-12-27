// Smoke de montaje: abre Chronicles (/) y Tactics (/#tactics) con una sesión simulada y
// falla si el juego lanza una excepción no capturada o deja la raíz vacía.
// Las llamadas a la API devolverán 401 (token falso): eso es esperado.
// Uso: node smoke/mount.mjs [baseUrl]   (por defecto http://localhost:4173/)
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { performance } from 'node:perf_hooks';

const base = process.argv[2] || 'http://localhost:4173/';
// Vite may name a shared *static* chunk after the sheet. Only the exact
// isDynamicEntry file identifies the actual deferred character-sheet module.
const manifest = JSON.parse(readFileSync(new URL('../dist/.vite/manifest.json', import.meta.url), 'utf8'));
const sheetLazyEntries = Object.values(manifest).filter((chunk) =>
  chunk?.isDynamicEntry && /\/ChroniclesCharacterSheet-[^/]+\.js$/.test('/' + chunk.file));
if (sheetLazyEntries.length !== 1) {
  throw new Error('Expected one deferred character-sheet entry in the Vite manifest; found '
    + sheetLazyEntries.length);
}
const sheetLazyAsset = sheetLazyEntries[0].file;

// Rollup may also create shared assets named "ChroniclesShop". Identify the
// true lazy entry by the manifest instead of a filename-prefix heuristic.
const shopLazyEntries = Object.entries(manifest).filter(([source, chunk]) =>
  /(?:^|\/)ChroniclesShop\.jsx$/.test(source) && chunk?.isDynamicEntry).map(([, chunk]) => chunk);
if (shopLazyEntries.length !== 1) {
  throw new Error('Expected one deferred ChroniclesShop entry in the Vite manifest; found '
    + shopLazyEntries.length);
}
const shopLazyAsset = shopLazyEntries[0].file;

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = false;

// Diagnostics only: preserve existing late-error window and visual assertions.
function phaseDone(label, phase, started) {
  const seconds = ((performance.now() - started) / 1000).toFixed(2);
  console.log(`CHRONICLES_MOUNT_PHASE label=${label} phase=${phase} seconds=${seconds}`);
}

// Freeze the *entrypoint* JavaScript, not the DOM, to exercise the HTML shell
// users see with a cold cache or slow network. No simulated login and no
// test-only runtime route: this loads the real built index.html and artwork.
for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
  const ctx = await browser.newContext({ viewport });
  await ctx.route('**/assets/*.js', (route) => route.fulfill({
    status: 200, contentType: 'application/javascript', body: '',
  }));
  const page = await ctx.newPage();
  try {
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    const shell = page.locator('#root > .chronicles-boot');
    await shell.waitFor({ state: 'visible', timeout: 10_000 });
    const geometry = await page.evaluate(() => {
      const shell = document.querySelector('#root > .chronicles-boot');
      const title = shell?.querySelector('.chronicles-boot__title');
      const crest = shell?.querySelector('.chronicles-boot__crest');
      const track = shell?.querySelector('.chronicles-boot__track');
      const artwork = shell?.querySelector('.chronicles-boot__art');
      const rect = (element) => {
        const bounds = element?.getBoundingClientRect();
        return bounds && { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height };
      };
      return {
        screen: rect(shell), title: rect(title), crest: rect(crest), track: rect(track),
        artworkLoaded: Boolean(artwork?.complete && artwork.naturalWidth),
        crestLoaded: Boolean(crest?.complete && crest.naturalWidth),
        horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
        status: shell?.getAttribute('role'),
      };
    });
    const fits = (rect) => rect && rect.width > 0 && rect.height > 0
      && rect.left >= -1 && rect.top >= -1
      && rect.left + rect.width <= viewport.width + 1
      && rect.top + rect.height <= viewport.height + 1;
    if (geometry.status !== 'status' || !geometry.artworkLoaded || !geometry.crestLoaded ||
      geometry.horizontalOverflow || !fits(geometry.title) || !fits(geometry.crest) ||
      !fits(geometry.track) || geometry.screen?.width < viewport.width - 1 ||
      geometry.screen?.height < viewport.height - 1) {
      throw new Error('First-paint loader fails viewport contract: ' + JSON.stringify(geometry));
    }
    await page.screenshot({ path: 'smoke-loader-' + viewport.width + '.png' });
    console.log('OK   First-paint loading: ' + viewport.width + 'x' + viewport.height);
  } catch (error) {
    failed = true;
    console.log('FAIL First-paint loading:', viewport.width, error.message);
  } finally {
    await ctx.close();
  }
}

for (const [label, hash] of [['Chronicles', ''], ['Tactics', '#tactics']]) {
  const totalStarted = performance.now();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => {
    localStorage.setItem('chess-study-auth-token', 'smoke.invalid.token');
    localStorage.setItem('chess-study-auth-username', 'smoke');
  });
  const page = await ctx.newPage();
  const errors = [];
  const setupChunkRequests = [];
  const sheetChunkRequests = [];
  const shopChunkRequests = [];
  const upcoming='b'.repeat(40);
  const notes=JSON.stringify({schema:1,source_sha:upcoming,entries:[
    {id:'release-notice-details',kind:'new',text:'Ya instalada'},
    {id:'next-one',kind:'new',text:'Nueva expedición'}, {id:'next-two',kind:'fix',text:'Guardado más claro'},
    {id:'next-three',kind:'improvement',text:'Exploración mejorada'}, {id:'next-four',kind:'fix',text:'Cuarta novedad'},
  ]});
  await page.route('**/release.json*', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ release: 'v16.6dm46zfrv', build: upcoming, player_notes:{sha256:createHash('sha256').update(notes).digest('hex'),bytes:Buffer.byteLength(notes)} }),
  }));
  await page.route('**/release-notes.json*', route=>route.fulfill({status:200,contentType:'application/json',body:notes}));
  page.on('pageerror', (e) => errors.push(e.message));
  // The book must not download either the party editor or the character sheet.
  // Inspect real browser requests rather than source-code import strings.
  page.on('request', (request) => {
    const url = request.url();
    if (/\/assets\/ChroniclesCharacterSetup-[^/]+\.js(?:\?|$)/.test(url)) {
      setupChunkRequests.push(url);
    }
    // Never match by chunk-name prefix: Rollup can assign the same prefix
    // to a shared static JS/CSS dependency needed by the expedition book.
    if (url.split('?')[0].endsWith('/' + sheetLazyAsset)) {
      sheetChunkRequests.push(url);
    }
    if (url.split('?')[0].endsWith('/' + shopLazyAsset)) {
      shopChunkRequests.push(url);
    }
  });
  // Con sesión, la raíz entra directa al juego (sin vestíbulo).
  const navigationStarted = performance.now();
  if (label === 'Chronicles') {
    // The landing screen makes background/failed sync calls that can keep the
    // network non-idle well after the actual book is rendered. Verify *real*
    // React/menu readiness instead of a network quiet period.
    await page.goto(base + hash, { waitUntil: 'load' });
    const book = page.locator('[data-chronicles-save-menu]');
    await book.waitFor({ state: 'visible', timeout: 20_000 });
    await page.waitForFunction(() => {
      const menu = document.querySelector('[data-chronicles-save-menu]');
      if (!menu || !menu.querySelector('[data-chronicles-primary-action]')) return false;
      // The initial remote catalog must either succeed or expose its real
      // recovery error. Never call a still-loading skeleton "ready".
      if (menu.querySelector('.chronicles-save-menu__sync[role="status"]')) return false;
      const visibleImages = [...document.images].filter((image) => image.getClientRects().length);
      return document.fonts.status === 'loaded'
        && visibleImages.every((image) => image.complete && image.naturalWidth > 0);
    }, undefined, { timeout: 20_000 });
  } else {
    // Tactics was already ready in ~1 second; keep its old strict path.
    await page.goto(base + hash, { waitUntil: 'networkidle' });
  }
  phaseDone(label, 'navigation', navigationStarted);
  // Keep the six-second late-exception observation window unchanged.
  const lateErrorsStarted = performance.now();
  await page.waitForTimeout(6000);
  phaseDone(label, 'late-errors', lateErrorsStarted);
  if (label === 'Chronicles' && setupChunkRequests.length) {
    throw new Error('Expedition book loaded character setup code before the editor was requested: '
      + JSON.stringify(setupChunkRequests));
  }
  if (label === 'Chronicles' && sheetChunkRequests.length) {
    throw new Error('Expedition book loaded the deferred character-sheet module before a hero was inspected: '
      + JSON.stringify({ sheetLazyAsset, requests: sheetChunkRequests }));
  }
  if (label === 'Chronicles' && shopChunkRequests.length) {
    throw new Error('Expedition book loaded the deferred merchant room before visiting a shop: '
      + JSON.stringify({ shopLazyAsset, requests: shopChunkRequests }));
  }
  const assertionStarted = performance.now();
  const rootLength = (await page.innerHTML('#root')).length;
  // Where the authenticated MM3 HUD is present, the objective is a
  // one-line navigational hint, not a tall message hiding the stage.
  // The full quest text must stay accessible via title/Crónica.
  if (label === 'Chronicles') {
    const objective = await page.evaluate(() => {
      const button = document.querySelector('[data-chronicles-objective]');
      if (!button || !button.getClientRects().length) return null;
      const content = button.querySelector('b');
      return {
        panelHeight: button.parentElement.getBoundingClientRect().height,
        textOverflow: getComputedStyle(content).textOverflow,
        whiteSpace: getComputedStyle(content).whiteSpace,
        fullText: content.textContent.trim(),
        title: button.title,
      };
    });
    if (objective && (objective.panelHeight > 48 || objective.textOverflow !== 'ellipsis'
      || objective.whiteSpace !== 'nowrap' || !objective.title.includes(objective.fullText))) {
      throw new Error('Desktop objective must be compact, readable via Crónica: ' + JSON.stringify(objective));
    }
  }
  // Authenticated notice: no forced navigation, cancellation preserves the
  // current page and postponing hides only the current notice.
  const releaseNotice = page.getByRole('status').filter({ hasText: 'Nueva versión disponible' });
  await releaseNotice.waitFor({ timeout: 12_000 });
  const detail=releaseNotice.getByText('Novedades (4)',{exact:true});
  await detail.waitFor({timeout:10_000});
  await detail.click();
  await releaseNotice.getByText('Nueva expedición',{exact:true}).waitFor();
  if(await releaseNotice.getByText('Ya instalada',{exact:true}).count()) throw new Error('Already installed note must be filtered');
  await releaseNotice.getByText('Más novedades',{exact:true}).click();
  if(!await releaseNotice.getByText('Cuarta novedad',{exact:true}).isVisible())throw new Error('Additional notes must be reachable');
  const reloadAction = releaseNotice.getByRole('button', { name: 'Recargar', exact: true });
  const laterAction = releaseNotice.getByRole('button', { name: 'Después', exact: true });
  let confirmation = null;
  let navigated = false;
  const onNavigation = (frame) => { if (frame === page.mainFrame()) navigated = true; };
  page.on('framenavigated', onNavigation);
  page.once('dialog', async (dialog) => {
    confirmation = { type: dialog.type(), message: dialog.message() };
    await dialog.dismiss();
  });
  await reloadAction.click();
  if (confirmation?.type !== 'confirm' || !confirmation.message.includes('Guarda antes')
      || navigated || !(await releaseNotice.isVisible())) {
    throw new Error(label + ': cancelled release reload must preserve the page');
  }
  await laterAction.click();
  await releaseNotice.waitFor({ state: 'hidden' });
  page.off('framenavigated', onNavigation);
  if (navigated) throw new Error(label + ': postponing must not navigate');
  console.log('OK   Releases: explicit reload, cancel and postpone in ' + label);
  phaseDone(label, 'assertions', assertionStarted);
  const slug = label.toLowerCase();
  const screenshotStarted = performance.now();
  await page.screenshot({ path: `smoke-${slug}.png` });
  phaseDone(label, 'screenshot', screenshotStarted);
  const ok = errors.length === 0 && rootLength > 500;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}: root=${rootLength} errors=${JSON.stringify(errors)}`);
  if (!ok) failed = true;
  await ctx.close();
  phaseDone(label, 'total', totalStarted);
}


// An unauthenticated client must see an accessible, explicit update action.
// The real Pages manifest is emitted from VITE_BUILD_SHA; this browser route
// substitutes a newer SHA so the notice is tested without deploying a release.
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Block only release-dismissal storage, not authentication or game storage.
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('chronicles-release-dismissed:')) throw new DOMException('Blocked', 'SecurityError');
      return original.call(this, key, value);
    };
  });
  let incomingBuild = 'b'.repeat(40);
  await page.route('**/release.json*', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ release: 'v16.6dm46zfrv', build: incomingBuild }),
  }));
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  const banner = page.getByRole('status').filter({ hasText: 'Nueva versión disponible' });
  try {
    await banner.waitFor({ timeout: 12_000 });
    const update = await banner.getByRole('button', { name: 'Recargar', exact: true }).count();
    const defer = await banner.getByRole('button', { name: 'Ahora no' }).count();
    if (update !== 1 || defer !== 1 || errors.length) throw new Error('missing actions or page errors');
    await banner.getByRole('button', { name: 'Ahora no' }).click();
    await banner.waitFor({ state: 'hidden' });
    // Rechecking the same build must preserve an in-memory dismissal even
    // when the attempt to persist it failed.
    const recheck = page.waitForResponse(response => response.url().includes('/release.json?'));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await (await recheck).finished();
    // Allow the response body and the React commit to settle; a negative
    // visibility assertion immediately after the network event is insufficient.
    await page.waitForTimeout(250);
    if (await banner.isVisible()) throw new Error('Dismissed SHA reappeared with blocked storage');
    incomingBuild = 'c'.repeat(40);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await banner.waitFor({ state: 'visible', timeout: 12_000 });
    console.log('OK   Releases: login refresh, blocked-storage dismissal and new SHA');
  } catch (error) {
    failed = true;
    console.log('FAIL Releases:', error.message, errors);
  }
  await ctx.close();
}

// The real transition presentation must not look like a full-screen
// interrupting cinematic. Test its authored CSS at desktop, portrait phone
// and narrow landscape sizes (the real game checks reducer and focus logic).
for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  try {
    await page.setContent(`
      <div class="chronicles-area-transition" data-chronicles-area-transition>
        <section class="chronicles-area-transition__card" role="dialog" aria-modal="true">
          <div class="chronicles-area-transition__eyebrow">UN NUEVO UMBRAL</div>
          <h2>¿Quieres salir de Swordhaven hacia Camino de los Estandartes?</h2>
          <p>La compañía espera tu decisión.</p>
          <div class="chronicles-area-transition__actions">
            <button data-area-transition-cancel>No · Esc</button>
            <button class="is-primary" data-area-transition-accept>Sí · Enter</button>
          </div>
        </section>
      </div>
    `);
    await page.addStyleTag({ path: 'src/components/ChroniclesAreaTransition.css' });
    const geometry = await page.evaluate(() => {
      const overlay = document.querySelector('[data-chronicles-area-transition]');
      const card = overlay.querySelector('[role="dialog"]');
      const buttons = [...card.querySelectorAll('button')];
      const rect = (element) => {
        const { left, top, bottom, right, width, height } = element.getBoundingClientRect();
        return { left, top, bottom, right, width, height };
      };
      return {
        card: rect(card),
        buttons: buttons.map(rect),
        blur: getComputedStyle(overlay).backdropFilter,
        scrim: getComputedStyle(overlay).backgroundColor,
        scrollWidth: document.documentElement.scrollWidth,
      };
    });
    const scrimOpacity = geometry.scrim.startsWith('rgba(')
      ? Number(geometry.scrim.split(',').at(-1).replace(')', '').trim()) : 1;
    const clearView = geometry.blur === 'none' && scrimOpacity <= .25;
    const compact = geometry.card.width <= 480 && geometry.card.height <= 240
      && geometry.card.left >= 0 && geometry.card.right <= viewport.width
      && geometry.card.top >= 0 && geometry.card.bottom <= viewport.height
      && geometry.scrollWidth <= viewport.width
      && geometry.buttons.every((button) => button.height >= 44 && button.width >= 80);
    if (!clearView || !compact ||
      (viewport.width >= 1025 && geometry.card.bottom >= viewport.height - 65)) {
      throw new Error('Travel confirmation obscures viewport: ' + JSON.stringify(geometry));
    }
    await page.locator('[data-area-transition-cancel]').focus();
    await page.keyboard.press('Tab');
    if (!(await page.locator('[data-area-transition-accept]').evaluate((button) => button === document.activeElement))) {
      throw new Error('Travel confirmation buttons are not keyboard reachable');
    }
    await page.screenshot({ path: 'smoke-travel-confirm-' + viewport.width + '.png' });
    console.log('OK   Compact travel choice: ' + viewport.width + 'x' + viewport.height);
  } catch (error) {
    failed = true;
    console.log('FAIL Compact travel choice:', viewport.width, error.message);
  } finally {
    await ctx.close();
  }
}

await browser.close();
process.exit(failed ? 1 : 0);
