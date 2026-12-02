import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {priceTiers} from '../src/data/pricing.mjs';
import {formOrigin, previewFormOrigin} from '../language/markup.mjs';

const target = process.argv[2];
assert.ok(process.argv.length === 3 && /^(?:https:\/\/(?:flex-web\.fr|[0-9a-f]{24}--flex-webb\.netlify\.app)|http:\/\/127\.0\.0\.1:\d+)\/?$/.test(target),
  'Pass the immutable Netlify preview, flex-web.fr or a local preview origin');
const origin = new URL(target).origin;
const guides = [
  'combien-coute-site-internet-savoie',
  'site-internet-artisan-haute-savoie',
  'creation-site-internet-savoie-comparatif',
];
const quote = '/demarrer/?service=site';
const normalize = value => value.replace(/\s+/gu, ' ').trim();

function allowedRequest(request, guide) {
  const url = new URL(request.url());
  if (request.method() !== 'GET') return false;
  if ([formOrigin, previewFormOrigin].includes(url.origin)) {
    return ['/site-contacts.js', '/call-options.css', '/call-options.js'].includes(url.pathname) && !url.search;
  }
  if (url.origin !== origin || /^\/(?:api|admin|\.netlify)(?:\/|$)/.test(url.pathname)) return false;
  if (request.isNavigationRequest()) return [guide, quote, '/contact/'].includes(url.pathname + url.search);
  if (url.pathname.startsWith('/language-assets/data/')) return url.pathname.endsWith('.json');
  return ['script', 'stylesheet', 'font', 'image'].includes(request.resourceType());
}

async function checkOffers(page, language) {
  const rows = (await page.locator('article tr, article li').allInnerTexts()).map(normalize);
  for (const tier of priceTiers.web) {
    assert.ok(rows.some(row => row.includes(tier.name[language]) && row.includes(tier.price[language])),
      'Missing visible price for ' + tier.name[language]);
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    'Page overflows the viewport in ' + language);
}

async function checkFaq(page) {
  const visible = await page.locator('article #faq h3').evaluateAll(headings =>
    headings.map(h => [h.innerText.trim(), h.nextElementSibling.innerText.trim()]));
  const structured = await page.locator('script[type="application/ld+json"]').evaluateAll(scripts =>
    scripts.flatMap(s => JSON.parse(s.textContent)['@graph'] || [])
      .filter(node => node['@type'] === 'FAQPage')
      .flatMap(node => node.mainEntity.map(q => [q.name, q.acceptedAnswer.text])));
  assert.ok(visible.length > 0);
  assert.deepEqual(visible, structured);
}

async function chooseLanguage(page, lang) {
  await page.locator('[data-fw-language="' + lang + '"]:visible').first().click();
  await page.waitForFunction(value => document.documentElement.lang.split('-')[0] === value, lang);
}

async function check(browser, slug, viewport, javaScriptEnabled) {
  const path = '/journal/' + slug + '/';
  const context = await browser.newContext({
    viewport, javaScriptEnabled, locale:'fr-FR', serviceWorkers:'block', reducedMotion:'reduce',
    storageState:{cookies:[], origins:[{origin, localStorage:[{name:'flex-web-cookie-consent', value:'refused'}]}]},
  });
  const errors = [];
  let closing = false;
  try {
    await context.addCookies([{name:'fw_reading_language', value:'fr', url:origin}]);
    await context.routeWebSocket('**/*', ws => ws.close());
    await context.route('**/*', async route => {
      const request = route.request();
      if (request.method() !== 'GET' && request.method() !== 'HEAD') {
        errors.push('Blocked unexpected ' + request.method() + ' to ' + new URL(request.url()).pathname);
      }
      if (!allowedRequest(request, path)) return route.abort();
      try {
        const response = await route.fetch({maxRedirects:0, maxRetries:2});
        if (response.status() >= 300 && response.status() < 400) return await route.abort();
        await route.fulfill({response});
      } catch (error) {
        if (!closing) {
          errors.push(route.request().url() + ' ' + error.message);
          await route.abort().catch(() => {});
        }
      }
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    assert.equal((await page.goto(origin + path, {waitUntil:'load'})).status(), 200);
    const heading = page.getByRole('heading', {level:1});
    const frenchTitle = normalize(await heading.innerText());
    assert.match(frenchTitle, /site internet/i);
    assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://flex-web.fr' + path);
    const cta = page.locator('article aside a[href="' + quote + '"]');
    assert.ok(await cta.isVisible());
    assert.match(await cta.innerText(), /devis/i);
    await checkOffers(page, 'fr');
    if (slug === guides[0]) await checkFaq(page);

    if (javaScriptEnabled) {
      await chooseLanguage(page, 'en');
      assert.match(await heading.innerText(), /website/i);
      assert.match(await cta.innerText(), /quote/i);
      await checkOffers(page, 'en');
      assert.equal(page.url(), origin + path);
      await chooseLanguage(page, 'fr');
      assert.equal(normalize(await heading.innerText()), frenchTitle);
      assert.match(await cta.innerText(), /devis/i);
      await checkOffers(page, 'fr');
    }

    const [destination] = await Promise.all([
      page.waitForResponse(r => r.url() === origin + quote && r.request().isNavigationRequest()),
      cta.click(),
    ]);
    assert.equal(destination.status(), 200);
    await page.waitForURL(origin + quote, {waitUntil:'load'});
    // The existing form enables its fieldset on hydration. With JS disabled,
    // verify the native navigation and the server-rendered website selection.
    const formPlan = page.locator('form select[name="planId"]' + (javaScriptEnabled ? ':enabled' : ''));
    await formPlan.waitFor({state:'visible'});
    assert.equal(await formPlan.inputValue(), 'essentielle');
    assert.match(await formPlan.locator('option:checked').innerText(), /essentielle/i);
    if (!javaScriptEnabled && !await formPlan.isEnabled()) {
      const phone = page.locator('a[href="tel:+33757830262"]:visible');
      // The public domain includes a native phone link. Netlify previews
      // expose the same number via the existing quote form’s help link.
      if (new URL(origin).hostname.endsWith('.netlify.app') && await phone.count() === 0) {
        const [help] = await Promise.all([
          page.waitForResponse(r => r.url() === origin + '/contact/' && r.request().isNavigationRequest()),
          page.getByRole('link', {name:'Besoin d’aide ?'}).click(),
        ]);
        assert.equal(help.status(), 200);
        await page.waitForURL(origin + '/contact/', {waitUntil:'load'});
      }
      assert.ok(await phone.count(), 'No visible phone fallback');
    }
    assert.deepEqual(errors, []);
  } finally {
    closing = true;
    await context.close();
  }
}

const browser = await chromium.launch();
try {
  for (const slug of guides) {
    for (const viewport of [{width:390,height:844}, {width:1440,height:900}]) {
      for (const js of [false,true]) {
        try {
          await check(browser, slug, viewport, js);
        } catch (error) {
          throw new Error([slug, viewport.width + 'px', js ? 'JS on' : 'JS off'].join(' / '), {cause:error});
        }
      }
      console.log(slug, viewport.width + 'px', 'passed with and without JavaScript');
    }
  }
  console.log('12 journeys checked, including 6 English/French round trips. No quote submitted.');
} finally {
  await browser.close();
}
