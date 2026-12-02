import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const origin = new URL(process.argv[2]).origin;
const cases = [
  ['/creation-site-internet/', 'gemini', 'https://gemini.google.com/'],
  ['/creation-application-mobile/', 'claude', 'https://claude.ai/'],
  ['/pricing/', 'chatgpt', 'https://chatgpt.com/'],
  ['/en/websites/', 'grok', 'https://grok.com/'],
  ['/en/applications/', 'copilot', 'https://copilot.microsoft.com/'],
  ['/en/pricing/', 'perplexity', 'https://www.perplexity.ai/'],
];

async function setConsent(page, state) {
  await page.evaluate(value => {
    localStorage.setItem('flex-web-cookie-consent', value);
    window.dispatchEvent(new Event('flexweb-consent-change'));
  }, state);
}

async function measurement(page) {
  return page.evaluate(() => ({
    events: Array.from(window.dataLayer || []).filter(args => args[0] === 'event' && args[1] === 'ai_referral').map(args => args[2]),
    session: JSON.parse(sessionStorage.getItem('flexweb-acquisition-v1')),
  }));
}

async function verify(browser, [route, source, referer], initial) {
  const language = route.startsWith('/en/') ? 'en' : 'fr';
  const context = await browser.newContext({locale:language, serviceWorkers:'block'});
  try {
    await context.addCookies([{name:'fw_reading_language', value:language, url:origin}]);
    await context.addInitScript(state => localStorage.setItem('flex-web-cookie-consent',state), initial);
    // Keep requests on the tested host and reject all writes, APIs and third-party pixels.
    await context.route('**/*', request => {
      const url = new URL(request.request().url());
      if (url.origin !== origin || request.request().method() !== 'GET' || /^\/(?:api|\.netlify)\//.test(url.pathname)) {
        return request.abort();
      }
      return request.continue();
    });

    const page = await context.newPage();
    const response = await page.goto(origin + route, {referer, waitUntil:'networkidle', timeout:30000});
    assert.equal(response?.status(), 200, route);
    assert.equal(new URL(page.url()).pathname, route);
    assert.equal(await page.evaluate(() => document.referrer),referer);

    if (initial === 'refused') {
      assert.deepEqual(await measurement(page), {events:[], session:null}, route);
      await setConsent(page, 'accepted');
    }
    const expected = {ai_source:source, landing_language:language, page_location:origin + route};
    const stored = {channel:'Assistant IA', landing:route, language, aiSource:source};
    assert.deepEqual(await measurement(page), {events:[expected], session:stored}, route + ' after consent');

    await setConsent(page, 'accepted');
    assert.deepEqual(await measurement(page), {events:[expected], session:stored}, route + ' repeated consent');

    // Revocation removes the attribution. An event already queued while consented remains in the test log.
    await setConsent(page, 'refused');
    assert.deepEqual(await measurement(page), {events:[expected], session:null}, route + ' after revocation');
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch();
try {
  for (const offer of cases) {
    await Promise.all(['accepted','refused'].map(initial => verify(browser, offer, initial)));
    console.log(offer[0] + ' — ' + offer[1] + ' / acceptation, refus et retrait vérifiés');
  }
} finally {
  await browser.close();
}
