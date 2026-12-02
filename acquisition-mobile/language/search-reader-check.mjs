import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const [origin, mode] = process.argv.slice(2);
assert.match(origin ?? '', /^https:\/\/(?:flex-web\.fr|[0-9a-f]{24}--flex-webb\.netlify\.app)$/);
assert.ok(mode === undefined || mode === '--local-reader');
const readerPath = '/language-assets/reader.mjs';
const localReader = mode && await readFile(new URL('../../public' + readerPath, import.meta.url));
const offer = '/creation-site-internet/';
const english = '/en/websites/';
const guide = '/journal/combien-coute-site-internet-savoie/';
const webQuote = '/demarrer/';
const appQuote = '/demarrer/application/';
const canonicalOrigin = 'https://flex-web.fr';
const browser = await chromium.launch();
const controlsReady = page => page.waitForFunction(() => window.readerAudit?.ready);
const mistral = name => 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ' +
  'MistralAI-' + name + '/1.0; +https://docs.mistral.ai/robots)';

async function openContext({ agent, staticPage = false, expectCanonical = false } = {}) {
  // Requests always identify as this test, even when the JS environment simulates a crawler.
  const context = await browser.newContext({
    userAgent: 'FlexWeb-Language-Compatibility-Audit/1.0',
    javaScriptEnabled: !staticPage, serviceWorkers: 'block', locale: 'en-US',
  });
  const requests = { reader: 0, country: 0 };
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== origin || !['GET', 'HEAD'].includes(req.method())) return route.abort();
    if (url.pathname === '/api/langue/') {
      requests.country++;
      return route.fulfill({ json: { language: 'en' } });
    }
    if (url.pathname.startsWith('/api/')) return route.abort();
    if (url.pathname === readerPath) {
      requests.reader++;
      if (localReader) return route.fulfill({ body: localReader, contentType: 'text/javascript' });
    }
    return route.continue();
  });
  if (!staticPage) {
    await context.addInitScript(({ agent, expectCanonical }) => {
      if (agent) Object.defineProperty(navigator, 'userAgent', { get: () => agent });
      const state = window.readerAudit = { ready: false, geo: 0 };
      // installControls dispatches this synchronously after routeForPath has resolved.
      // The next task runs after start() has reached the UA decision or initiated fetch.
      document.addEventListener('flexweb:language', () => setTimeout(() => { state.ready = true; }, 0));
      const fetchOriginal = window.fetch.bind(window);
      window.fetch = (input, ...args) => {
        if (new URL(input instanceof Request ? input.url : input, location.href).pathname === '/api/langue/') {
          state.geo++;
          // Keep the original document available for inspection when a regression occurs.
          if (expectCanonical) return Promise.reject(new Error('Unexpected region lookup in crawler test'));
        }
        return fetchOriginal(input, ...args);
      };
    }, { agent, expectCanonical });
  }
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  return { context, page, requests };
}

async function visit(page, route) {
  const response = await page.goto(origin + route, { waitUntil: 'domcontentloaded' });
  assert.equal(response.status(), 200, route);
}
async function documentState(page) {
  return {
    path: new URL(page.url()).pathname,
    lang: (await page.locator('html').getAttribute('lang')).split('-')[0],
    canonical: await page.evaluate(() => document.querySelector('link[rel=canonical]')?.getAttribute('href') ?? null),
    robots: await page.locator('meta[name=robots]').getAttribute('content'),
    title: await page.title(),
    heading: (await page.locator('h1').innerText()).trim(),
  };
}

const baselines = new Map();
async function captureStaticPages() {
  const { context, page, requests } = await openContext({ staticPage: true });
  try {
    for (const route of [offer, guide, english, webQuote, appQuote]) {
      await visit(page, route);
      const state = await documentState(page);
      assert.equal(state.path, route);
      assert.equal(state.lang, route === english ? 'en' : 'fr', route);
      if ([webQuote, appQuote].includes(route)) {
        assert.match(state.robots, /\bnoindex\b/i, route);
      } else {
        assert.equal(state.canonical, canonicalOrigin + route);
        assert.doesNotMatch(state.robots, /\bnoindex\b/i, route);
      }
      assert.ok(state.heading && state.title, route);
      baselines.set(route, state);
    }
    assert.equal(requests.country, 0);
  } finally { await context.close(); }
}

async function canonicalReading([agent, route]) {
  const { context, page, requests } = await openContext({ agent, expectCanonical: true });
  try {
    await visit(page, route);
    await controlsReady(page);
    assert.equal(await page.evaluate(() => window.readerAudit.geo), 0, agent + ' requested a region on ' + route);
    assert.equal(requests.country, 0);
    assert.ok(requests.reader > 0);
    assert.deepEqual(await documentState(page), baselines.get(route), agent);
    console.log('Langue canonique vérifiée', agent, route);
  } finally { await context.close(); }
}

async function automaticReading(route, agent) {
  const { context, page, requests } = await openContext({ agent });
  try {
    await visit(page, route);
    const target = route === offer ? english : route;
    await page.waitForURL(origin + target);
    await page.waitForFunction(() => document.documentElement.lang.split('-')[0] === 'en');
    await controlsReady(page);
    const automatic = await documentState(page);
    assert.equal(automatic.canonical, canonicalOrigin + target);
    assert.notEqual(automatic.heading, baselines.get(route).heading);
    assert.equal(requests.country, 1);
    assert.ok(requests.reader > 0);
    await page.locator('[data-fw-language="fr"]:visible').first().click();
    await page.waitForURL(origin + route);
    await page.waitForFunction(() => document.documentElement.lang.split('-')[0] === 'fr');
    assert.deepEqual(await documentState(page), baselines.get(route));
    assert.ok((await context.cookies()).some(c => c.name === 'fw_reading_language' && c.value === 'fr'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await controlsReady(page);
    assert.deepEqual(await documentState(page), baselines.get(route));
    assert.equal(requests.country, 1, 'The saved choice should bypass geolocation');
    console.log('Lecture anglaise et retour au français vérifiés', agent ?? 'visiteur', route);
  } finally { await context.close(); }
}

try {
  await captureStaticPages();
  const cases = [
    [mistral('Index'), offer], [mistral('User'), guide], [mistral('Index'), english],
    ['Google-GeminiNotebook', guide], ['meta-webindexer/1.1', offer], ['meta-externalfetcher/1.1', guide],
    [mistral('User'), webQuote], ['Google-GeminiNotebook', appQuote],
    ['YouBot/1.0', offer], ['Googlebot', offer], ['bingbot', guide],
    ['OAI-SearchBot', guide], ['ChatGPT-User', offer], ['Claude-SearchBot', offer], ['PerplexityBot', guide],
  ];
  // Bound parallel GET traffic and let every open browser context close on failure.
  for (let i = 0; i < cases.length; i += 3) {
    const results = await Promise.allSettled(cases.slice(i, i + 3).map(canonicalReading));
    for (const result of results) if (result.status === 'rejected') throw result.reason;
  }
  await automaticReading(offer);
  await automaticReading(guide);
  await automaticReading(offer, mistral('Training'));
  console.log(baselines.size, 'HTML statiques,', cases.length, 'lectures canoniques et 3 parcours de changement de langue vérifiés');
} finally { await browser.close(); }
