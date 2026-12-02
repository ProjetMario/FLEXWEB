import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {applyCountryMenus, countryMenuRoutes} from './country-menus.mjs';

const [target, mode] = process.argv.slice(2);
assert.ok(process.argv.length <= 4 && /^(?:https:\/\/(?:flex-web\.fr|[0-9a-f]{24}--flex-webb\.netlify\.app))\/?$/.test(target ?? ''),
  'Pass flex-web.fr or the immutable Netlify preview');
assert.ok(mode === undefined || mode === '--local-menus', 'Optional --local-menus tests the local HTML change only');
const origin = new URL(target).origin;
const quote = '/demarrer/application/';
const cookie = 'fw_reading_language';
const pages = {
  '/applications/suisse-romande/': {
    country:'CH', fr:'Développement d’applications mobiles pour la Suisse romande',
    en:'Development of mobile applications for French-speaking Switzerland',
  },
  '/applications/belgique-francophone/': {
    country:'BE', fr:'Création d’applications mobiles pour la Belgique francophone',
    en:'Creation of mobile applications for French-speaking Belgium',
  },
};
assert.deepEqual(Object.keys(pages).sort(), [...countryMenuRoutes].sort());

async function protect(context, routePath) {
  await context.routeWebSocket('**/*', socket => socket.close());
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== origin || req.method() !== 'GET') return route.abort();
    if (req.isNavigationRequest()) {
      if (![routePath, quote].includes(url.pathname)) return route.abort();
      if (mode === '--local-menus' && url.pathname === routePath) {
        const response = await route.fetch({maxRedirects:0});
        assert.equal(response.status(), 200);
        const headers = response.headers();
        for (const name of ['content-length','content-encoding','etag']) delete headers[name];
        return route.fulfill({status:200, headers, body:applyCountryMenus(await response.text(), routePath)});
      }
      return route.continue();
    }
    if (url.pathname.startsWith('/language-assets/data/') && url.pathname.endsWith('.json')) return route.continue();
    // Load only same-site presentation code and static assets. Keep conversion scripts and telemetry offline.
    if (/^\/(?:_astro|mobile-assets|language-assets|studio-redesign)\/.+\.(?:m?js|css|woff2?|ttf|svg|webp|png|jpe?g)$/.test(url.pathname)
        && !/analytics|acquisition[.]astro|conversionevents[.]astro/i.test(url.pathname)) return route.continue();
    if (url.pathname === '/logo.png') return route.continue();
    return route.abort();
  });
}

async function checkPage(page, url, lang, details) {
  await page.waitForFunction(expected => document.documentElement.lang.split('-')[0] === expected, lang);
  const title = page.getByRole('heading', {level:1, name:details[lang], exact:true});
  await title.waitFor({state:'visible'});
  assert.equal(page.url(), url.href);
  const canonical = 'https://flex-web.fr' + url.pathname;
  assert.equal(await page.locator('head link[rel="canonical"]').getAttribute('href'), canonical);
  const alternates = await page.locator('head link[rel="alternate"][hreflang]').evaluateAll(nodes =>
    nodes.map(n => [n.hreflang,n.href]).sort());
  assert.deepEqual(alternates, [['fr',canonical],['x-default',canonical]]);
  const label = lang === 'fr' ? 'Voir FootNation sur Google Play' : 'View FootNation on Google Play';
  const proof = page.locator('main [data-footnation-android-proof]').getByRole('link',{name:label,exact:true});
  assert.ok(await proof.isVisible(), 'The localised Android proof is visible');
  const href = new URL(await proof.getAttribute('href'));
  assert.equal(href.origin + href.pathname, 'https://play.google.com/store/apps/details');
  assert.equal(href.searchParams.get('id'), 'com.footnation.app');
  assert.equal(href.searchParams.get('gl'), details.country);
  assert.ok(['fr',lang].includes(href.searchParams.get('hl')));
}

async function controls(page, width, url, current) {
  const menu = width === 390 ? page.locator('header details.menu') : null;
  if (menu && await menu.getAttribute('open') === null) await menu.locator(':scope > summary').click();
  const nav = menu ? menu.locator('nav') : page.locator('header nav.desktop');
  const buttons = {};
  for (const [lang, text, label] of [['fr','Français','Lire cette page en français'], ['en','English','Read this page in English']]) {
    const link = nav.getByRole('link', {name:label, exact:true});
    await link.waitFor({state:'visible', timeout:8000});
    assert.equal((await link.innerText()).trim(), text);
    assert.equal(await link.getAttribute('lang'), lang);
    assert.equal(new URL(await link.getAttribute('href'), origin).href, url.href);
    assert.equal(await link.getAttribute('aria-current'), lang === current ? 'true' : null);
    if (lang === 'en') assert.equal(await link.getAttribute('hreflang'), null, 'English is an in-place reading');
    buttons[lang] = link;
  }
  return buttons;
}

async function openQuote(page, width) {
  const summary = page.locator('header details.menu[open] > summary');
  if (width === 390 && await summary.count()) await summary.click();
  const cta = page.locator('main a[href="' + quote + '"]:visible').first();
  const [navigation] = await Promise.all([
    page.waitForResponse(response => response.url() === origin + quote && response.request().isNavigationRequest()),
    cta.click(),
  ]);
  assert.equal(navigation.status(), 200);
  assert.equal(new URL(page.url()).pathname, quote);
  const field = page.locator('form select[name="applicationTier"]:enabled');
  await field.waitFor({state:'visible'});
  assert.ok(await field.locator('option[value="essentielle"]').count());
}

async function journey(browser, route, width) {
  const context = await browser.newContext({viewport:{width,height:820}, locale:'fr-FR', serviceWorkers:'block'});
  try {
    await context.addCookies([{name:cookie, value:'fr', url:origin}]);
    await protect(context, route);
    const page = await context.newPage();
    const url = new URL(route + '?lecture=pays#faq', origin);
    const details = pages[route];
    const response = await page.goto(url.href, {waitUntil:'domcontentloaded'});
    assert.equal(response?.status(), 200, route);
    await checkPage(page, url, 'fr', details);
    for (const [from,to] of [['fr','en'],['en','fr']]) {
      const links = await controls(page, width, url, from);
      await links[to].click();
      await checkPage(page, url, to, details);
      assert.equal((await context.cookies(origin)).find(c => c.name === cookie)?.value, to);
      await page.reload({waitUntil:'domcontentloaded'});
      await checkPage(page, url, to, details);
      assert.equal((await context.cookies(origin)).find(c => c.name === cookie)?.value, to);
      await controls(page, width, url, to);
      await openQuote(page, width);
      if (to === 'en') {
        await page.goto(url.href, {waitUntil:'domcontentloaded'});
        await checkPage(page, url, 'en', details);
      }
    }
    console.log(route, width + 'px', 'FR → EN → FR, navigation, Android et devis vérifiés');
  } finally { await context.close(); }
}

const browser = await chromium.launch();
try {
  for (const route of countryMenuRoutes) {
    for (const width of [390,1440]) {
      try { await journey(browser, route, width); }
      catch (error) { throw new Error(route + ' ' + width + 'px', {cause:error}); }
    }
  }
} finally { await browser.close(); }
