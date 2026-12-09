// Standalone fixture: loads the actual PRASARA browser runtime without Next.js or credentials.
// PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs node --test tests/fixtures/global-back-qa/runtime.browser.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const origin = 'http://prasara-fixture.test';
const scripts = new Map(await Promise.all(['navigation-runtime.js', 'navigation-history.mjs'].map(async filename =>
  ['/' + filename, await readFile(new URL('../../../lib/' + filename, import.meta.url), 'utf8')])));
const markup = `<!doctype html><meta charset="utf-8"><title>PRASARA navigation QA fixture</title>
<style>body {margin:0; min-height:3000px} #controls {position:fixed;top:0;left:0;background:white} #scroller {position:fixed;top:130px;left:0;height:100px;width:130px;overflow:auto} #scroller div {height:1000px}</style>
<div id="controls">
 <button id="page">Go to detail</button><button id="third">Go to another module</button>
 <button id="replace">Replace query</button><button id="duplicate">Push exact URL</button>
 <button id="back">Back in header</button><button id="top">Open sheet</button>
 <button id="nested">Open nested modal</button><button id="manual">Close current sheet manually</button><button id="dismiss">Dismiss top through normal UI</button>
 <button id="scope">Switch business</button>
</div>
<div id="scroller" data-nav-scroll="fixture-list"><div>Scrollable list</div></div>
<script type="module">
  import {ensureNavigation} from '/navigation-runtime.js';
  const nav = ensureNavigation();
  const clicks = [];
  const dismissals = [];
  const events = [];
  history.replaceState({...history.state, testNextRouterFlag: true}, '', location.href);
  nav.boundary('user:business-a');
  function open(label) {
    const el = document.createElement('div');
    el.dataset.layer = label; document.body.append(el);
    const close = () => { el.remove(); events.push(label); };
    const unregister = nav.register(close);
    clicks.push(() => { if (el.isConnected) { unregister(); close(); return true; } return false; });
    dismissals.push(() => { if (!el.isConnected) return false; unregister.dismiss(); return true; });
  }
  document.querySelector('#page').onclick = () => history.pushState({testNextRouterFlag:true}, '', '/belanja/produk/dummy?tab=harga');
  document.querySelector('#third').onclick = () => history.pushState({testNextRouterFlag:true}, '', '/tindak-lanjut');
  document.querySelector('#replace').onclick = () => history.replaceState({testNextRouterFlag:true}, '', '?ref=search');
  document.querySelector('#duplicate').onclick = () => history.pushState({testNextRouterFlag:true}, '', location.href);
  document.querySelector('#back').onclick = () => nav.back('/barang', href => history.replaceState({}, '', href));
  document.querySelector('#top').onclick = () => open('sheet');
  document.querySelector('#nested').onclick = () => open('nested');
  document.querySelector('#manual').onclick = () => [...clicks].reverse().some(close => close());
  document.querySelector('#dismiss').onclick = () => [...dismissals].reverse().some(close => close());
  document.querySelector('#scope').onclick = () => nav.boundary('user:business-b');
  window.qa = { nav, events };
</script>`;
const packageFile = process.env.PLAYWRIGHT_MODULE;
const engines = (process.env.PLAYWRIGHT_ENGINES || 'chromium').split(',').map(s => s.trim()).filter(Boolean);
const playwright = packageFile ? await import(pathToFileURL(packageFile)) : null;
const regions = [['chromium', { width: 1280, height: 800 }], ['webkit', { width: 390, height: 844 }]];
if (!engines.length || engines.some(engine => !regions.some(([name]) => name === engine))) {
  throw new Error('PLAYWRIGHT_ENGINES must contain chromium, webkit, or both');
}

for (const [engine, viewport] of regions.filter(([name]) => engines.includes(name))) {
  test(`PRASARA History runtime in ${engine}`, { skip: !playwright && 'Set PLAYWRIGHT_MODULE to run the browser fixture' }, async t => {
    const env = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
    const browser = await playwright[engine].launch(engine === 'chromium' && env
      ? { executablePath: env, args: ['--no-sandbox', '--disable-dev-shm-usage'] } : {});
    t.after(() => browser.close());
    async function pageAt(path, run) {
      const ctx = await browser.newContext({ viewport });
      try {
        const page = await ctx.newPage();
        await page.route(origin + '/**', route => {
          const body = scripts.get(new URL(route.request().url()).pathname);
          return route.fulfill({ contentType: body ? 'application/javascript' : 'text/html', body: body || markup });
        });
        await page.goto(origin + path);
        await page.waitForFunction(() => !!window.qa);
        await run(page);
      } finally { await ctx.close(); }
    }
    const url = (page, path) => page.waitForURL(origin + path);
    const click = (page, name) => page.locator('#' + name).click();
    const layerCount = (page, count) => page.waitForFunction(n => document.querySelectorAll('[data-layer]').length === n, count);

    await t.test('header prefers actual entered route, recent query replacement and debounce on exact URL', () =>
      pageAt('/pencarian?q=beras', async page => {
        const length = await page.evaluate(() => history.length);
        await click(page, 'duplicate');
        assert.equal(await page.evaluate(() => history.length), length);
        await click(page, 'replace');
        await url(page, '/pencarian?ref=search');
        await click(page, 'page');
        await url(page, '/belanja/produk/dummy?tab=harga');
        assert.equal(await page.evaluate(() => history.state.testNextRouterFlag), true);
        await click(page, 'back');
        await url(page, '/pencarian?ref=search');
        await page.goForward({ waitUntil: 'commit' });
        await url(page, '/belanja/produk/dummy?tab=harga');
      }));
    await t.test('native Back closes one layer per action and header Back reaches the source', () =>
      pageAt('/barang', async page => {
        await click(page, 'page');
        await click(page, 'top');
        await click(page, 'nested');
        await layerCount(page, 2);
        await page.goBack({ waitUntil: 'commit' });
        await layerCount(page, 1);
        assert.deepEqual(await page.evaluate(() => window.qa.events), ['nested']);
        await click(page, 'back');
        await layerCount(page, 0);
        await url(page, '/belanja/produk/dummy?tab=harga');
        await click(page, 'back');
        await url(page, '/barang');
      }));
    await t.test('a manually closed overlay does not add an empty Back step', () =>
      pageAt('/barang', async page => {
        await click(page, 'page');
        await click(page, 'top');
        await click(page, 'manual');
        await layerCount(page, 0);
        await page.goBack({ waitUntil: 'commit' });
        await url(page, '/barang');
      }));
    await t.test('normal sheet dismissal and reopening does not leave duplicate Back steps', () =>
      pageAt('/barang', async page => {
        await click(page, 'page');
        const length = await page.evaluate(() => history.length);
        for (let i=0; i<3; i++) {
          await click(page, 'top');
          await layerCount(page, 1);
          await click(page, 'dismiss');
          await layerCount(page, 0);
          assert.equal(await page.evaluate(() => history.length), length + 1);
        }
        await page.goBack({ waitUntil: 'commit' });
        await url(page, '/barang');
      }));
    await t.test('internal navigation out of nested sheets returns to the source only once', () =>
      pageAt('/barang', async page => {
        await click(page, 'page');
        await click(page, 'top');
        await click(page, 'nested');
        await click(page, 'third');
        await layerCount(page, 0);
        await page.goBack({ waitUntil: 'commit' });
        await url(page, '/belanja/produk/dummy?tab=harga');
        await page.goBack({ waitUntil: 'commit' });
        await url(page, '/barang');
      }));
    await t.test('direct entry uses a replace fallback on header Back only', () =>
      pageAt('/belanja/produk/dummy', async page => {
        assert.equal(await page.evaluate(() => window.qa.nav.canBack()), false);
        const length = await page.evaluate(() => history.length);
        await click(page, 'back');
        await url(page, '/barang');
        assert.equal(await page.evaluate(() => history.length), length);
      }));
    await t.test('explicit business switch blocks crossing old history and clears snapshots', () =>
      pageAt('/barang', async page => {
        const oldView = await page.evaluate(() => {
          const nav = window.qa.nav, view = nav.entry().view;
          nav.write(view, 'query', 'business-a-only');
          return view;
        });
        await click(page, 'page');
        await click(page, 'scope');
        assert.equal(await page.evaluate(view => window.qa.nav.read(view, 'query'), oldView), undefined);
        assert.equal(await page.evaluate(() => window.qa.nav.canBack()), false);
        await page.goBack({ waitUntil: 'commit' });
        await url(page, '/belanja/produk/dummy?tab=harga');
        await click(page, 'third');
        await page.goBack({ waitUntil: 'commit' });
        await url(page, '/belanja/produk/dummy?tab=harga');
      }));
    await t.test('snapshots and marked internal scroll are restored per history visit', () =>
      pageAt('/barang', async page => {
        const view = await page.evaluate(() => {
          const { nav } = window.qa; const view = nav.entry().view;
          nav.write(view, 'draft', { filter:'beras', page:3, input:'dummy' });
          window.scrollTo(0, 710); document.querySelector('#scroller').scrollTop = 181;
          return view;
        });
        await page.waitForFunction(() => scrollY === 710 && document.querySelector('#scroller').scrollTop === 181);
        // Wait until dispatch of both scroll events, not merely the updated offsets.
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await click(page, 'page');
        await page.evaluate(() => { window.scrollTo(0, 0); document.querySelector('#scroller').scrollTop = 0; });
        await click(page, 'back');
        await url(page, '/barang');
        await page.waitForFunction(() => scrollY === 710 && document.querySelector('#scroller').scrollTop === 181);
        assert.deepEqual(await page.evaluate(id => window.qa.nav.read(id,'draft'), view), { filter:'beras', page:3, input:'dummy' });
      }));
  });
}
