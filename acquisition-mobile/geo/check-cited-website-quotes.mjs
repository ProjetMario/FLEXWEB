import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {applyCitedWebsiteQuotes, citedWebsiteRoutes, prepareWebsiteNavigationAsset, websiteNavigationAssetPath} from './cited-website-quotes.mjs';
import {websiteQuote, websiteTiers, websiteTierQuote} from '../src/data/cited-website-quotes.mjs';

const [target, option] = process.argv.slice(2);
assert.match(target || '', /^https:\/\/(?:flex-web\.fr|[0-9a-f]{24}--flex-webb\.netlify\.app)\/?$/);
assert.ok(option === undefined || option === '--simulate');
const origin = new URL(target).origin;
const candidate = new Map();
if (option === '--simulate') {
  const bundle = await fetch(origin + '/_astro/Navigation.lE17ow59.js');
  assert.equal(bundle.status, 200);
  const {path, bytes} = prepareWebsiteNavigationAsset(await bundle.arrayBuffer());
  candidate.set(path, {body:bytes, contentType:'text/javascript'});
  for (const route of citedWebsiteRoutes) {
    const response = await fetch(origin + route);
    assert.equal(response.status, 200);
    const html = applyCitedWebsiteQuotes(await response.text(), route);
    assert.equal(applyCitedWebsiteQuotes(html, route), html);
    candidate.set(route, {body:html, contentType:'text/html'});
  }
}

async function check(browser, route, mobile) {
  const width = mobile ? 390 : 1366;
  const context = await browser.newContext({viewport:{width,height:850}, locale:'fr-FR', isMobile:mobile, hasTouch:mobile, serviceWorkers:'block'});
  try {
    await context.addCookies([{name:'fw_reading_language', value:'fr', url:origin}]);
    await context.routeWebSocket('**/*', socket => socket.close());
    await context.route('**/*', async request => {
      const url = new URL(request.request().url());
      if (!['GET','HEAD'].includes(request.request().method()) || url.origin !== origin ||
          /^\/(?:api|admin|analytics|metrics|\.netlify|espace-projet)(?:\/|$)/.test(url.pathname)) return request.abort();
      const simulated = candidate.get(url.pathname);
      return simulated ? request.fulfill(simulated) : request.continue();
    });

    const page = await context.newPage();
    page.setDefaultTimeout(16000);
    const visit = async () => {
      const response = await page.goto(origin + route, {waitUntil:'domcontentloaded'});
      assert.equal(response.status(), 200);
      assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), 'https://flex-web.fr' + route);
      const nav = page.locator('astro-island[opts*="Navbar"]:not([ssr])');
      await nav.locator('nav').first().waitFor();
      assert.equal(await nav.getAttribute('component-url'), websiteNavigationAssetPath);
      return nav;
    };
    const nav = await visit();
    await page.getByRole('button', {name:'Je refuse'}).click();
    const forms = page.locator('astro-island:not([ssr]) form');
    async function follow(link, expected, tier) {
      assert.equal(await link.getAttribute('href'), expected);
      const [response] = await Promise.all([
        page.waitForNavigation({waitUntil:'domcontentloaded'}),
        mobile ? link.tap() : link.click(),
      ]);
      assert.equal(response.status(), 200);
      assert.equal(page.url(), origin + expected);
      const plan = forms.locator('select[name=planId]');
      await plan.waitFor();
      assert.equal(await plan.inputValue(), tier);
      assert.deepEqual(await plan.locator('option').evaluateAll(options => options.map(o => o.value)), websiteTiers);
      const profile = forms.locator('select[name=clientType]');
      assert.deepEqual(await profile.locator('option').evaluateAll(options => options.map(o => o.value)), ['pro', 'particulier']);
      await profile.selectOption('particulier');
      assert.equal(await plan.inputValue(), tier);
      assert.equal(await page.evaluate(() => localStorage.getItem('flex-web-cookie-consent')), 'refused');
    }
    if (mobile) await nav.getByRole('button',{name:'Ouvrir le menu'}).tap();
    await follow(nav.getByRole('link',{name:'Devis gratuit',exact:true}), websiteQuote, 'essentielle');
    for (const tier of websiteTiers) {
      await visit();
      const link = page.locator('main p a[data-conversion-event="quote_click"][href="' + websiteTierQuote(tier) + '"]').filter({has:page.locator('strong')});
      assert.equal(await link.count(), 1);
      await follow(link, websiteTierQuote(tier), tier);
    }
    console.log(route, width + 'px', 'menu et trois offres, choix professionnel/particulier vérifiés');
  } finally { await context.close(); }
}

const browser = await chromium.launch();
try {
  for (const route of citedWebsiteRoutes) {
    for (const mobile of [false,true]) await check(browser, route, mobile);
  }
} finally { await browser.close(); }
