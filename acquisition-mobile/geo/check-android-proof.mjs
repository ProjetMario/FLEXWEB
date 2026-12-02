import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {parseSitemap} from '../catalogue/inventory.mjs';

const target = process.argv[2];
assert.ok(process.argv.length === 3 && /^(?:https:\/\/(?:flex-web\.fr|[0-9a-f]{24}--flex-webb\.netlify\.app)|http:\/\/127\.0\.0\.1:\d+)\/?$/.test(target ?? ''),
  'Pass the immutable Netlify preview, flex-web.fr or a local preview origin');
const origin = new URL(target).origin;
const production = 'https://flex-web.fr';
const quote = '/demarrer/application/';
const routes = new Map([
  ['/realisations/footnation/', 'FR'], ['/en/case-studies/footnation/', 'FR'],
  ['/applications/android/', 'FR'], ['/en/applications/android/', 'FR'],
  ['/creation-application-mobile/', 'FR'], ['/en/applications/', 'FR'],
  ['/applications/suisse-romande/', 'CH'], ['/applications/belgique-francophone/', 'BE'],
]);
const language = route => route.startsWith('/en/') ? 'en' : 'fr';
const review = '2026-12-02';
const store = 'https://play.google.com/store/apps/details';
const applicationId = 'com.footnation.app';
const appleId = '/id6803557829';
const selector = '[data-footnation-android-proof] a[href^="https://play.google.com/store/apps/details"]';

function checkStoreLink(href, lang, country) {
  const url = new URL(href);
  assert.equal(url.origin + url.pathname, store);
  assert.deepEqual([...url.searchParams].sort(), [['gl', country], ['hl', lang], ['id', applicationId]]);
  assert.equal(url.hash, '');
}

async function read(path) {
  const response = await fetch(origin + path, {redirect:'error', signal:AbortSignal.timeout(30000)});
  assert.equal(response.status, 200, path);
  return response.text();
}

async function checkResources() {
  const children = ['/sitemaps/principal-1.xml','/sitemaps/english-1.xml'];
  const index = parseSitemap(await read('/sitemap.xml'), true);
  const documents = await Promise.all(children.map(async child => {
    assert.equal(index.filter(entry => entry.loc === production + child).length, 1, child);
    return parseSitemap(await read(child));
  }));
  for (const route of routes.keys()) {
    const expectedChild = language(route) === 'en' ? 1 : 0;
    const entries = documents[expectedChild].filter(entry => entry.loc === production + route);
    assert.equal(entries.length, 1, route);
    assert.equal(entries[0].lastmod?.slice(0, 10), review, route);
    assert.ok(!documents[1 - expectedChild].some(entry => entry.loc === production + route), route);
  }
  for (const path of ['/llms.txt', '/llms-full.txt', '/ai-overview.txt']) {
    const text = await read(path);
    const links = text.match(/https:\/\/play\.google\.com\/store\/apps\/details\?[^\s)<>"\]]+/gu) ?? [];
    const matches = links.filter(link => new URL(link).searchParams.get('id') === applicationId);
    assert.equal(matches.length, 1, 'Expected one FootNation Google Play listing in ' + path);
    checkStoreLink(matches[0], 'fr', 'FR');
  }
}

async function checkCase(page, href) {
  const articles = await page.locator('script[type="application/ld+json"]').evaluateAll(scripts =>
    scripts.flatMap(s => JSON.parse(s.textContent)['@graph'] ?? []).filter(e => e['@type'] === 'Article'));
  assert.equal(articles.length, 1);
  const app = articles[0].about;
  assert.equal(app['@type'], 'MobileApplication');
  assert.equal(app.name, 'FootNation');
  assert.deepEqual([...app.operatingSystem].sort(), ['Android','iOS','iPadOS'].sort());
  assert.ok(app.downloadUrl.includes(href), 'Visible Google Play URL missing from Article');
  const apple = app.downloadUrl.find(link => {
    const url = new URL(link);
    return url.origin === 'https://apps.apple.com' && url.pathname.endsWith(appleId);
  });
  assert.ok(apple, 'FootNation Apple listing missing from Article');
  const ios = page.locator('main a[href="' + apple + '"]:visible').first();
  assert.ok(await ios.count(), 'Existing Apple listing must still be visible');
}

// Only the requested pages, the form, language dictionaries and their local static assets are needed.
// Third-party destinations, analytics calls, beacons, and all writes are blocked before they leave the browser.
async function protect(context) {
  await context.routeWebSocket('**/*', socket => socket.close());
  await context.route('**/*', route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== origin || req.method() !== 'GET') return route.abort();
    if (req.isNavigationRequest()) {
      return (routes.has(url.pathname) || url.pathname === quote) && !url.search ? route.continue() : route.abort();
    }
    const asset = /\.(?:m?js|css|woff2?|ttf|svg|ico|webp|png|jpe?g|avif)$/i.test(url.pathname);
    if ((asset && !/^\/(?:api|admin|\.netlify)\//.test(url.pathname)) ||
        (url.pathname.startsWith('/language-assets/data/') && url.pathname.endsWith('.json'))) return route.continue();
    return route.abort();
  });
}

async function openQuote(page, cta, route) {
  const [navigation] = await Promise.all([
    page.waitForResponse(r => r.url() === origin + quote && r.request().isNavigationRequest()),
    cta.click(),
  ]);
  assert.equal(navigation.status(), 200, route);
  const tier = page.locator('form select[name="applicationTier"]:enabled');
  await tier.waitFor({state:'visible'});
  assert.ok(await tier.locator('option[value="essentielle"]').count(), 'Expected existing mobile quote form');
}

async function checkEnglishReading(page, route, country) {
  await page.goto(origin + route, {waitUntil:'domcontentloaded'});
  const controls = page.locator('[data-fw-language="en"]');
  await controls.first().waitFor({state:'attached'});
  const menu = page.locator('header details.menu');
  if (!await page.locator('[data-fw-language="en"]:visible').count()) {
    await menu.locator(':scope > summary').click();
  }
  await page.locator('[data-fw-language="en"]:visible').first().click();
  await page.waitForFunction(() => document.documentElement.lang.split('-')[0] === 'en');
  const openMenu = page.locator('header details.menu[open] > summary:visible');
  if (await openMenu.count()) await openMenu.click();
  assert.equal(page.url(), origin + route, 'The region must retain its own page during reading');
  const proof = page.locator('main [data-footnation-android-proof]');
  const link = proof.getByRole('link', {name:'View FootNation on Google Play', exact:true});
  await link.waitFor({state:'visible'});
  const prose = (await proof.innerText()).replace(/\s+/gu, ' ').trim();
  assert.ok(prose.includes('FootNation also has an Android version.'), route + ' translated evidence');
  assert.ok(prose.includes('FLEX IMMO') && prose.includes('developer'), route + ' English developer attribution');
  const href = await link.getAttribute('href');
  const listingLanguage = new URL(href).searchParams.get('hl');
  assert.ok(['fr','en'].includes(listingLanguage), 'Unexpected Google Play listing language');
  checkStoreLink(href, listingLanguage, country);
  const cta = page.locator('main a[href="' + quote + '"]:visible').first();
  const ctaText = (await cta.innerText()).trim();
  assert.match(ctaText, /project|quote/i, route + ' English quote CTA');
  await openQuote(page, cta, route);

}

async function checkPage(page, route, country, hydrated) {
  const response = await page.goto(origin + route, {waitUntil:'domcontentloaded'});
  assert.equal(response?.status(), 200, route);
  assert.equal(page.url(), origin + route);
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), production + route);
  assert.equal((await page.locator('html').getAttribute('lang')).split('-')[0], language(route));
  const link = page.locator('main').locator(selector);
  assert.equal(await link.count(), 1, route + ' editorial Google Play link');
  if (hydrated) await page.locator('astro-island:not([ssr])').first().waitFor({state:'attached'});
  const details = link.locator('xpath=ancestor::details[not(@open)]');
  if (await details.count()) await details.locator(':scope > summary').click();
  await link.scrollIntoViewIfNeeded();
  assert.ok(await link.isVisible(), route);
  const expectedLabel = language(route) === 'en' ? 'View FootNation on Google Play' : 'Voir FootNation sur Google Play';
  assert.equal((await link.innerText()).trim(), expectedLabel, route);
  const href = await link.getAttribute('href');
  checkStoreLink(href, language(route), country);
  if (route.endsWith('/footnation/')) await checkCase(page, href);

  const cta = page.locator('main a[href="' + quote + '"]:visible').first();
  assert.ok(await cta.count(), route + ' application quote');
  if (hydrated) await openQuote(page, cta, route);
}

async function newReadingContext(browser, width, hydrated, lang) {
  const context = await browser.newContext({javaScriptEnabled:hydrated, viewport:{width,height:820},
    locale:lang === 'fr' ? 'fr-FR' : 'en-GB', serviceWorkers:'block'});
  await context.addCookies([{name:'fw_reading_language', value:lang, url:origin}]);
  await protect(context);
  return context;
}

await checkResources();
const browser = await chromium.launch();
try {
  for (const [width, hydrated] of [[1280, false], [390, true], [1280, true]]) {
    for (const lang of ['fr','en']) {
      const context = await newReadingContext(browser, width, hydrated, lang);
      try {
        const page = await context.newPage();
        for (const [route, country] of routes) {
          if (language(route) !== lang) continue;
          try { await checkPage(page, route, country, hydrated); }
          catch (error) { throw new Error(route + ' ' + width + 'px, JavaScript=' + hydrated, {cause:error}); }
        }
      } finally { await context.close(); }
    }
  }
  for (const width of [390, 1280]) {
    for (const [route, country] of routes) {
      if (country === 'FR') continue;
      const context = await newReadingContext(browser, width, true, 'fr');
      try { await checkEnglishReading(await context.newPage(), route, country); }
      catch (error) { throw new Error(route + ' English reading, ' + width + 'px', {cause:error}); }
      finally { await context.close(); }
    }
  }
} finally { await browser.close(); }
console.log('Eight HTML pages, 20 browser quote journeys (including four regional English readings), three public text resources and eight sitemap entries verified.');
