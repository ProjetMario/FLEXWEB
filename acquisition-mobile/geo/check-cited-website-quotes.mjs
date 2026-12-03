import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {
  applyTerritorialWebsiteQuotes, territorialWebsiteRoutes, prepareWebsiteNavigationAsset,
  websiteNavigationAssetPath, websiteNavigationSourcePath,
} from './cited-website-quotes.mjs';
import {websiteQuote, websiteTiers, websiteTierQuote} from '../src/data/cited-website-quotes.mjs';

const [target, option] = process.argv.slice(2);
assert.match(target || '', /^https:\/\/(?:flex-web\.fr|[0-9a-f]{24}--flex-webb\.netlify\.app)\/?$/);
assert.ok(process.argv.length <= 4 && (option === undefined || option === '--simulate'));
const origin = new URL(target).origin;
const sample = [
  ['vevey', true], ['domancy', false], ['annecy', true], ['geneve', false],
  ['chambery', true], ['savoie', false], ['vevey', false], ['domancy', true],
].map(([slug, mobile]) => ({route:'/creation-site-internet-' + slug + '/', mobile}));
const controls = [
  {route:'/automatisation-ia-savoie/', service:'/demarrer/?service=automation', heading:/Automatisons votre activité/},
  {route:'/creation-application-mobile-annecy/', service:'/demarrer/application/', heading:/Votre application sur mesure/},
];
const sampleRoutes = new Set(sample.map(item => item.route));
for (const route of sampleRoutes) assert.ok(territorialWebsiteRoutes.includes(route), route);
for (const {route} of controls) assert.ok(!territorialWebsiteRoutes.includes(route), route);

const candidate = new Map();
if (option === '--simulate') {
  const bundle = await fetch(origin + websiteNavigationSourcePath, {redirect:'error', signal:AbortSignal.timeout(30000)});
  assert.equal(bundle.status, 200);
  const {path, bytes} = prepareWebsiteNavigationAsset(await bundle.arrayBuffer());
  candidate.set(path, {body:bytes, contentType:'text/javascript'});
  for (const route of sampleRoutes) {
    const response = await fetch(origin + route, {redirect:'error', signal:AbortSignal.timeout(30000)});
    assert.equal(response.status, 200);
    const html = applyTerritorialWebsiteQuotes(await response.text(), route);
    assert.equal(applyTerritorialWebsiteQuotes(html, route), html);
    candidate.set(route, {body:html, contentType:'text/html'});
  }
}

async function protect(context, route, destinations, writes) {
  await context.addCookies([{name:'fw_reading_language', value:'fr', url:origin}]);
  await context.routeWebSocket('**/*', socket => socket.close());
  await context.route('**/*', handler => {
    const request = handler.request();
    const url = new URL(request.url());
    if (!['GET','HEAD'].includes(request.method())) {
      writes.push([request.method(), url.pathname]);
      return handler.abort();
    }
    if (url.origin !== origin || /^\/(?:api|admin|analytics|metrics|\.netlify|espace-projet)(?:\/|$)/.test(url.pathname)) return handler.abort();
    if (request.isNavigationRequest()) {
      if (![route, ...destinations].includes(url.pathname + url.search)) return handler.abort();
    } else if (!['script','stylesheet','image','font','media'].includes(request.resourceType()) &&
               !/^\/language-assets\/data\/[\w./-]+\.json$/.test(url.pathname)) return handler.abort();
    const simulated = candidate.get(url.pathname);
    return simulated ? handler.fulfill(simulated) : handler.continue();
  });
}

async function visit(page, route) {
  const response = await page.goto(origin + route, {waitUntil:'domcontentloaded'});
  assert.equal(response.status(), 200, route);
  assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), 'https://flex-web.fr' + route);
  const nav = page.locator('astro-island[opts*="Navbar"]:not([ssr])');
  await nav.locator('nav').first().waitFor();
  return nav;
}

// Observe the real click on the source document after its analytics listener,
// before the browser follows the link and creates a fresh window.dataLayer.
async function observeRefusal(page) {
  await page.evaluate(() => {
    window.addEventListener('click', event => {
      const link = event.target.closest('a[href^="/demarrer/"]');
      if (!link) return;
      const events = Array.from(window.dataLayer || []).filter(args => args[0] === 'event'
        && ['quote_click','generate_lead'].includes(args[1])).map(args => args[1]);
      void window.recordRefusedQuote({href:link.getAttribute('href'), events,
        consent:localStorage.getItem('flex-web-cookie-consent'), attribution:sessionStorage.getItem('flexweb-acquisition-v1')});
    }, {once:true});
  });
}

async function follow(page, link, expected, mobile) {
  assert.equal(await link.getAttribute('href'), expected);
  const [response] = await Promise.all([
    page.waitForNavigation({waitUntil:'domcontentloaded'}),
    mobile ? link.tap() : link.click(),
  ]);
  assert.equal(response.status(), 200);
  assert.equal(page.url(), origin + expected);
}

async function check(browser, {route, mobile = false, service, heading}) {
  const width = mobile ? 390 : 1366;
  const context = await browser.newContext({viewport:{width,height:850}, locale:'fr-FR', isMobile:mobile, hasTouch:mobile, serviceWorkers:'block'});
  try {
    const writes = [], observed = [];
    const destinations = service ? [service] : [websiteQuote, ...websiteTiers.map(websiteTierQuote)];
    await protect(context, route, destinations, writes);
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    await page.exposeFunction('recordRefusedQuote', record => observed.push(record));
    const nav = await visit(page, route);
    await page.getByRole('button', {name:'Je refuse'}).click();
    await page.waitForFunction(() => localStorage.getItem('flex-web-cookie-consent') === 'refused');
    const asset = await nav.getAttribute('component-url');
    if (service) assert.notEqual(asset, websiteNavigationAssetPath, route);
    else assert.equal(asset, websiteNavigationAssetPath, route);
    if (mobile) await nav.getByRole('button',{name:'Ouvrir le menu'}).tap();

    for (const [index, dest] of destinations.entries()) {
      let link = nav.getByRole('link',{name:'Devis gratuit',exact:true});
      if (index > 0) {
        await visit(page, route);
        link = page.locator('main p a[data-conversion-event="quote_click"][href="' + dest + '"]').filter({has:page.locator('strong')});
        assert.equal(await link.count(), 1);
      }
      // The menu link is an uninstrumented React action. Observe conversion events on the three editorial links.
      if (index > 0) await observeRefusal(page);
      await follow(page, link, dest, mobile);
      if (service) {
        await page.getByRole('heading', {name:heading, level:1}).waitFor();
        await page.locator('astro-island:not([ssr]) form').waitFor();
      } else {
        const form = page.locator('astro-island:not([ssr]) form');
        const plan = form.locator('select[name=planId]');
        const tier = new URL(dest, origin).searchParams.get('offre') ?? 'essentielle';
        await plan.waitFor();
        await page.waitForFunction(value => document.querySelector('select[name=planId]')?.value === value, tier);
        assert.deepEqual(await plan.locator('option').evaluateAll(options => options.map(o => o.value)), websiteTiers);
        const profile = form.locator('select[name=clientType]');
        assert.deepEqual(await profile.locator('option').evaluateAll(options => options.map(o => o.value)), ['pro', 'particulier']);
        await profile.selectOption('particulier');
        assert.equal(await profile.inputValue(), 'particulier');
        assert.equal(await plan.inputValue(), tier);
      }
      assert.equal(await page.evaluate(() => localStorage.getItem('flex-web-cookie-consent')), 'refused');
    }
    assert.deepEqual(observed, destinations.slice(1).map(href => ({href, events:[], consent:'refused', attribution:null})), route);
    assert.deepEqual(writes, [], route + ' unexpected write');
    console.log(route, width + 'px', service ? 'devis du service vérifié' : 'menu, trois formules et profil particulier vérifiés');
  } finally { await context.close(); }
}

const browser = await chromium.launch();
try {
  const scenarios = [...sample, ...controls];
  for (let i=0; i<scenarios.length; i+=2) {
    await Promise.all(scenarios.slice(i,i+2).map(scenario => check(browser, scenario)));
  }
} finally { await browser.close(); }
