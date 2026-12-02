import assert from 'node:assert/strict';
import test from 'node:test';
import {regionalMobileQuote, regionalMobileRoutes} from './regional-mobile-offers.mjs';
import {
  applyRegionalMobileNavigation, prepareRegionalNavigationAsset, regionalNavigationAssetPath, regionalNavigationSourcePath,
} from './regional-mobile-navigation.mjs';

const origin = 'https://flex-web.fr';
const oldComponent = '/_astro/Navigation.lE17ow59.js';
const oldQuote = '/demarrer/?service=automation';
const sampleRoute = '/creation-application-mobile-savoie/';
const island = `<astro-island client="load" component-url="${oldComponent}" component-export="default" ssr><nav><a href="/automatisation-ia/">Automatisation IA</a><a href="${oldQuote}">Demander un devis</a></nav></astro-island>`;
const page = `<link rel="canonical" href="${origin + sampleRoute}">${island}<aside><a href="${oldQuote}">Autre offre</a></aside>`;
const edit = source => applyRegionalMobileNavigation(source, sampleRoute, regionalNavigationAssetPath);

test('only the two navigation attributes change and a retry is byte-for-byte identical', () => {
  const expected = page.replace(oldComponent, regionalNavigationAssetPath).replace(oldQuote, regionalMobileQuote);
  assert.equal(edit(page), expected);
  assert.equal(edit(expected), expected);
  assert.equal(applyRegionalMobileNavigation(page, '/', regionalNavigationAssetPath), page);
});

test('refuse unknown components, invalid inputs, competing buttons and partially updated navigation', () => {
  assert.throws(() => edit(page.replace(sampleRoute, '/different/')), /Wrong local page/);
  assert.throws(() => edit(page.replace(oldComponent, '/_astro/Navigation.new.js')), /Archived navigation island/);
  assert.throws(() => edit(page.replace('client="load"', 'client="idle"')));
  assert.throws(() => edit(page.replace('</nav>', '<a href="' + oldQuote + '">Unexpected</a></nav>')), /Navigation quote/);
  assert.throws(() => edit(page.replace(oldComponent, regionalNavigationAssetPath)), /Inconsistent/);
  assert.throws(() => edit(page.replace(oldQuote, regionalMobileQuote)), /Inconsistent/);
  assert.throws(() => applyRegionalMobileNavigation(page, sampleRoute, 'https://example.com/asset.js'), /Unknown navigation bundle/);
  assert.throws(() => prepareRegionalNavigationAsset(Buffer.from('irrelevant')), /deployed navigation bundle has changed/);
});

if (process.env.FLEXWEB_TEST_PUBLISHED_NAVIGATION === '1') {
  test('the seven published islands hydrate with the mobile app quote on desktop and in the mobile menu', {timeout:180000}, async () => {
    const {chromium} = await import('playwright');
    const read = async path => {
      const res = await fetch(origin + path, {redirect:'error', signal:AbortSignal.timeout(20000)});
      assert.equal(res.status, 200, path);
      return Buffer.from(await res.arrayBuffer());
    };
    const source = await read(regionalNavigationSourcePath);
    const {path, bytes} = prepareRegionalNavigationAsset(source);
    assert.equal(path, regionalNavigationAssetPath);
    assert.equal(bytes.toString().replaceAll(regionalMobileQuote, oldQuote), source.toString());
    const pages = new Map(await Promise.all(regionalMobileRoutes.map(async route =>
      [route, applyRegionalMobileNavigation((await read(route)).toString(), route, path)])));
    assert.equal(pages.size, 7);
    const browser = await chromium.launch();
    try {
      for (const width of [1280, 390]) {
        const context = await browser.newContext({viewport:{width,height:820}, locale:'fr-FR'});
        await context.route('**/*', request => {
          const resource = request.request(), url = new URL(resource.url());
          if (url.origin !== origin || resource.method() !== 'GET') return request.abort();
          if (pages.has(url.pathname)) return request.fulfill({contentType:'text/html; charset=utf-8', body:pages.get(url.pathname)});
          if (url.pathname === path) return request.fulfill({contentType:'text/javascript', body:bytes});
          if (resource.resourceType() === 'script' || resource.resourceType() === 'stylesheet') return request.continue();
          return request.abort();
        });
        const tab = await context.newPage();
        for (const route of pages.keys()) {
          await tab.goto(origin + route, {waitUntil:'domcontentloaded'});
          const menu = tab.locator('astro-island[component-url="' + path + '"]:not([ssr])');
          await menu.waitFor({state:'attached'});
          if (width === 390) await menu.getByRole('button', {name:'Ouvrir le menu'}).click();
          const cta = menu.getByRole('link', {name:/devis/i});
          assert.equal(await cta.count(), 1, route);
          assert.equal(await cta.getAttribute('href'), regionalMobileQuote, route);
          assert.equal(await cta.isVisible(), true, route);
        }
        await context.close();
      }
    } finally {
      await browser.close();
    }
  });
}
