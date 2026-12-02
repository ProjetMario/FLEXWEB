import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {metricAssets} from './regional-mobile-metrics.mjs';

const [target] = process.argv.slice(2);
assert.ok(process.argv.length === 3 && /^https:\/\/(?:flex-web\.fr|[0-9a-f]{24}--flex-webb\.netlify\.app)\/?$/.test(target),
  'An immutable preview or the public domain is required');
const origin = new URL(target).origin;
const assets = Object.keys(metricAssets);
const modules = assets.filter(path => path.includes('.astro_'));
const privacyMarker = 'synthetic-private-input';
const offerIds = ['essentielle', 'business', 'premium'];
const cases = [
  {city:'aix-les-bains', ref:'https://chatgpt.com/', ai:'chatgpt'},
  {city:'albertville', ref:'https://claude.ai/', ai:'claude', revoke:true},
  {city:'annecy', utm:'utm_source=gemini', ai:'gemini', language:'en'},
  {city:'chambery', ref:'https://copilot.microsoft.com/', ai:'copilot'},
  {city:'haute-savoie', ref:'https://grok.com/', ai:'grok', revoke:true},
  {city:'sallanches', ref:'https://www.perplexity.ai/', ai:'perplexity'},
  {city:'savoie', ref:'https://chatgpt.com/', utm:'utm_source=chatgpt&utm_medium=cpc', channel:'Campagne'},
  {city:'annecy', ref:'https://claude.ai/', ai:'claude', refuse:true},
  {city:'savoie', ref:'https://chatgpt.com.invalid/', channel:'Lien externe'},
  {city:'annecy', channel:'Accès direct'},
  {city:'chambery', ref:'https://chatgpt.com/', ai:'chatgpt', remembered:true},
];

// Never forward a test referrer, synthetic query, analytics SDK, API or write.
async function isolate(context, routePath, writes, loaded) {
  await context.routeWebSocket('**/*', socket => socket.close());
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (!['GET', 'HEAD'].includes(request.method())) {
      writes.push([request.method(), url.pathname]);
      return route.abort();
    }
    if (url.origin !== origin || /^\/(?:api|admin|\.netlify|espace-projet)(?:\/|$)/.test(url.pathname)) return route.abort();
    const headers = {...request.headers()};
    delete headers.referer;
    if (request.isNavigationRequest() && url.pathname === routePath) {
      const response = await route.fetch({url:origin + routePath, headers, maxRedirects:0});
      assert.equal(response.status(), 200, routePath);
      return route.fulfill({response});
    }
    if (assets.includes(url.pathname)) loaded.push(url.pathname);
    if (request.isNavigationRequest() && url.pathname !== '/demarrer/application/') return route.abort();
    return route.continue({headers});
  });
}

// Capture on the source document after its native document click listener,
// before the browser follows the quote link. Queued GA events stay local.
function snapshot(observeClick) {
  const read = () => ({
    entries:Array.from(window.dataLayer || []).filter(args => args[0] === 'event'
      && ['quote_click', 'ai_referral', 'generate_lead'].includes(args[1])).map(args => [args[1], args[2]]),
    session:JSON.parse(sessionStorage.getItem('flexweb-acquisition-v1')),
  });
  if (!observeClick) return read();
  window.addEventListener('click', event => {
    if (event.target.closest('a[data-conversion-event="quote_click"]')) void window.regionalClickSnapshot(read());
  }, {once:true});
}

async function verify(browser, scenario, index) {
  const path = '/creation-application-mobile-' + scenario.city + '/';
  const tier = offerIds[index % offerIds.length];
  const language = scenario.language || 'fr';
  const width = index % 2 ? 1440 : 390;
  const context = await browser.newContext({locale:'fr-FR', viewport:{width, height:900}, reducedMotion:'reduce', serviceWorkers:'block'});
  const writes = [], loaded = [], captured = [];
  try {
    await context.addCookies([{name:'fw_reading_language', value:'fr', url:origin}]);
    if (scenario.remembered) {
      await context.addInitScript(() => {
        if (localStorage.getItem('flex-web-cookie-consent') === null) localStorage.setItem('flex-web-cookie-consent', 'accepted');
      });
    }
    await isolate(context, path, writes, loaded);
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const url = new URL(path, origin);
    url.search = scenario.utm || '';
    url.searchParams.set('qa', privacyMarker);
    url.hash = privacyMarker;
    const response = await page.goto(url.href, {referer:scenario.ref, waitUntil:'load'});
    assert.equal(response.status(), 200);
    assert.equal(await page.evaluate(() => document.referrer), scenario.ref || '');
    const scripts = await page.locator('script[type="module"][src]').evaluateAll(nodes => nodes.map(n => new URL(n.src).pathname));
    for (const asset of modules) assert.equal(scripts.filter(src => src === asset).length, 1, 'Expected one module ' + asset);
    assert.deepEqual([...new Set(loaded)].sort(), [...assets].sort(), 'Module or dependency missing');
    if (!scenario.remembered) assert.deepEqual(await page.evaluate(snapshot), {entries:[], session:null}, 'Before consent');
    if (language === 'en') {
      await page.locator('[data-fw-language="en"]:visible').first().click();
      await page.waitForFunction(() => document.documentElement.lang === 'en');
    }
    const accept = page.getByRole('button', {name:/^(?:J.accepte|Accept)$/i});
    const refuse = page.getByRole('button', {name:/^(?:Je refuse|Decline)$/i});
    if (scenario.refuse) await refuse.click();
    else if (!scenario.remembered) await accept.click();
    const values = {ai_source:scenario.ai || 'unknown', landing_language:language, page_location:origin + path};
    const acquisition = {channel:scenario.channel || 'Assistant IA', landing:path, language};
    if (scenario.ai) acquisition.aiSource = scenario.ai;
    const events = scenario.ai && !scenario.refuse ? [['ai_referral', values]] : [];
    const previous = {entries:events, session:scenario.refuse ? null : acquisition};
    assert.deepEqual(await page.evaluate(snapshot), previous, 'Choice of consent and AI source');
    await page.evaluate(() => window.dispatchEvent(new Event('flexweb-consent-change')));
    assert.deepEqual(await page.evaluate(snapshot), previous, 'Repeated consent change');
    if (scenario.revoke) {
      await accept.waitFor({state:'hidden'});
      const settings = page.getByRole('button', {name:/^(?:Choix des cookies|Cookie settings)$/i});
      await settings.scrollIntoViewIfNeeded();
      await page.waitForFunction(() => !document.querySelector('footer')?.closest('astro-island[ssr]'));
      await settings.click();
      await refuse.click();
      assert.deepEqual(await page.evaluate(snapshot), {entries:events, session:null}, 'Revocation must erase attribution');
    }
    await page.exposeFunction('regionalClickSnapshot', data => captured.push(data));
    await page.evaluate(snapshot, true);
    const quote = '/demarrer/application/?offre=' + tier;
    const cta = page.locator('#budgets-application-mobile a[href="' + quote + '"]');
    const [dest] = await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}), cta.click()]);
    assert.equal(dest.status(), 200);
    assert.equal(page.url(), origin + quote);
    await page.waitForFunction(id => document.querySelector('select[name="applicationTier"]:enabled')?.value === id, tier);
    const consented = !scenario.refuse && !scenario.revoke;
    const quoteEvent = ['quote_click', {...values, service_type:'application', transport_type:'beacon'}];
    assert.deepEqual(captured, [{entries:consented ? [...events, quoteEvent] : events, session:consented ? acquisition : null}], 'Native click fields');
    assert.ok(!JSON.stringify(captured).includes(privacyMarker));
    assert.equal(await page.evaluate(() => localStorage.getItem('flex-web-cookie-consent')), consented ? 'accepted' : 'refused');
    const sessionOnForm = await page.evaluate(() => JSON.parse(sessionStorage.getItem('flexweb-acquisition-v1')));
    assert.deepEqual(sessionOnForm, consented ? acquisition : null, 'Acquisition on the selected quote form');
    assert.deepEqual(writes, [], 'An attempted write was blocked');
    console.log(path, width + 'px', language, scenario.ai || scenario.channel, scenario.revoke ? 'revoked' : scenario.refuse ? 'refused' : 'accepted', 'OK');
  } finally { await context.close(); }
}

const browser = await chromium.launch();
try {
  for (const [index, scenario] of cases.entries()) await verify(browser, scenario, index);
} finally { await browser.close(); }
