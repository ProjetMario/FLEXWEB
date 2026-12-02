import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
import {applyEnglishLocalEnquiries} from './english-local-enquiries.mjs';
import {formOrigin as productionFormOrigin, previewFormOrigin} from '../language/markup.mjs';

const production = 'https://flex-web.fr';
const servedOrigin = process.argv[2];
assert.ok(process.argv.length <= 3 && (servedOrigin === undefined
  || /^https:\/\/(?:flex-web\.fr|[a-f0-9]{24}--flex-webb\.netlify\.app)\/?$/.test(servedOrigin)),
'Expected no argument (simulation), https://flex-web.fr, or an immutable Flex-Web Netlify origin');
const origin = new URL(servedOrigin || production).origin;
const formOrigin = origin === production ? productionFormOrigin : previewFormOrigin;
const marker = 'fixture-local-enquiry';
const contact = '/en/contact/#contact-form';
const messageViews = [];
const families = {
  websites: {service:'site', main:'Describe your website project in English', quote:'Request a website quote in French'},
  applications: {service:'application', main:'Describe your application project in English'},
  'ai-automation': {service:'automation', main:'Describe your SEO or automation project in English', quote:'Request an automation quote in French'},
  crm: {service:'automation', main:'Describe your CRM project in English'},
};

function bounded(observation, label) {
  return Promise.race([
    observation,
    delay(15000, null, {ref:false}).then(() => { throw new Error('Timed out: ' + label); }),
  ]);
}

async function selectedFixture(path) {
  const response = await fetch(origin + path, {redirect:'error'});
  assert.equal(response.status, 200, path);
  const original = await response.text();
  const html = applyEnglishLocalEnquiries(path, original);
  assert.ok(html.includes('href="' + contact + '"'), 'Updated link missing from ' + path);
  return html;
}

// Only public documents and their static resources can issue a network GET.
// In simulation the tagged source is fulfilled locally. In served mode its marker
// is a fragment, so the document GET checks the canonical route on the selected host.
function publicGet(request, path, quote) {
  const url = new URL(request.url());
  if (request.method() !== 'GET' || ![origin, formOrigin].includes(url.origin)) return false;
  if (/^\/(?:api|\.netlify|admin|espace-projet)(?:\/|$)/.test(url.pathname)) return false;
  if (request.isNavigationRequest()) {
    if (url.origin === formOrigin) return url.pathname === '/en/' && !url.search;
    return url.pathname === path || (url.pathname === '/en/contact/' && !url.search)
      || (quote && url.pathname + url.search === quote);
  }
  return ['script', 'stylesheet', 'font', 'image', 'media'].includes(request.resourceType());
}

async function setConsent(page, state) {
  if (state === 'nojs') return;
  const choose = name => page.getByRole('button', {name, exact:true}).click();
  if (state === 'refused') await choose('Decline');
  else {
    await choose('Accept');
    if (state === 'revoked') {
      await choose('Cookie settings');
      await choose('Decline');
    }
  }
  assert.equal(await page.evaluate(() => localStorage.getItem('flex-web-cookie-consent')),
    state === 'accepted' ? 'accepted' : 'refused');
}

// Read the first-party event queue after the existing document click listener.
// A Playwright binding keeps the observation available after native navigation.
async function observeClick(page, records) {
  await page.exposeFunction('recordEnquiryTestClick', record => records.push(record));
  await page.evaluate(() => {
    window.addEventListener('click', event => {
      const link = event.target.closest('a[data-conversion-event]');
      if (!link) return;
      const events = Array.from(window.dataLayer || []).filter(args => args[0] === 'event'
        && ['contact_form_click', 'quote_click', 'generate_lead'].includes(args[1]));
      void window.recordEnquiryTestClick({
        href:link.getAttribute('href'),
        events:events.map(args => ({name:args[1], fields:args[2]})),
        attribution:sessionStorage.getItem('flexweb-acquisition-v1'),
      });
    }, {once:true});
  });
}

// Anchor scrolling may still be animating while the iframe's fields appear.
// Measure only after the actual contact document and its field have settled.
async function settledBox(page, element) {
  await page.waitForLoadState('load');
  let box = await element.boundingBox();
  let stable = 0;
  for (let attempt = 0; attempt < 30 && stable < 4; attempt++) {
    await delay(100);
    const next = await element.boundingBox();
    assert.ok(box && next, 'Message field missing');
    stable = Math.abs(next.y - box.y) < 1 ? stable + 1 : 0;
    box = next;
  }
  assert.equal(stable, 4, 'Contact form did not settle');
  return box;
}

async function verify(browser, family, html, viewport, state, useQuote) {
  const offer = families[family];
  const path = '/en/locations/' + family + '/saint-pierre-97416/';
  const quote = offer.quote ? '/demarrer/?service=' + offer.service : null;
  const target = useQuote ? quote : contact;
  const records = [];
  let writeAttempts = 0;
  let closing = false;
  let blockedFrame = false;
  let acceptFramePolicy;
  const framePolicy = new Promise(resolve => { acceptFramePolicy = resolve; });
  const context = await browser.newContext({
    locale:'en-GB', viewport, javaScriptEnabled:state !== 'nojs', serviceWorkers:'block',
  });
  try {
    await context.addCookies([{name:'fw_reading_language', value:'en', url:origin}]);
    await context.routeWebSocket('**/*', socket => socket.close());
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.method() !== 'GET') writeAttempts++;
      if (!publicGet(request, path, quote)) return route.abort();
      if (html !== null && request.isNavigationRequest() && url.origin === origin && url.pathname === path) {
        return route.fulfill({status:200, contentType:'text/html; charset=utf-8', body:html});
      }
      // Fetch each resource without forwarding an artificial referrer query or following redirects.
      const headers = {...request.headers()};
      if (headers.referer) {
        const ref = new URL(headers.referer);
        headers.referer = ref.origin + ref.pathname;
      }
      try {
        const response = await route.fetch({headers, maxRedirects:0});
        if (request.isNavigationRequest() && url.origin === formOrigin) {
          acceptFramePolicy(response.headers()['content-security-policy'] || '');
        }
        if (response.status() >= 300 && response.status() < 400) return await route.abort();
        return await route.fulfill({response});
      } catch (error) {
        if (!closing) throw error;
      }
    });

    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const frameDenial = new Promise(resolve => page.on('console', message => {
      if (message.type() === 'error' && message.text().includes('frame-ancestors')
          && message.text().includes(formOrigin)) resolve('blocked');
    }));
    const response = await page.goto(origin + path + (servedOrigin ? '#' : '?check=') + marker, {
      referer:'https://gemini.google.com/', waitUntil:'domcontentloaded',
    });
    assert.equal(response?.status(), 200);
    await setConsent(page, state);
    const main = page.getByRole('link', {name:offer.main, exact:true});
    assert.equal(await main.count(), 1);
    assert.equal(await main.getAttribute('href'), contact);
    assert.equal(await main.getAttribute('data-conversion-event'), 'contact_form_click');
    assert.equal(await main.getAttribute('data-conversion-service'), offer.service);
    assert.ok(await main.isVisible());
    const box = await main.boundingBox();
    assert.ok(box && box.width > 0 && box.x >= 0 && box.x + box.width <= viewport.width + 1, 'CTA clipped');
    let cta = main;
    if (quote) {
      const secondary = page.getByRole('link', {name:offer.quote, exact:true});
      assert.equal(await secondary.getAttribute('href'), quote);
      assert.equal(await secondary.getAttribute('hreflang'), 'fr');
      if (useQuote) cta = secondary;
    }
    if (state !== 'nojs') await observeClick(page, records);
    const [destination] = await Promise.all([
      page.waitForResponse(r => r.request().isNavigationRequest()
        && r.request().frame() === page.mainFrame() && r.url() === origin + target.split('#')[0]),
      cta.click(),
    ]);
    assert.equal(destination.status(), 200);
    await page.waitForURL(origin + target, {waitUntil:'domcontentloaded'});
    assert.equal(page.url(), origin + target);

    if (useQuote) {
      await page.locator('form select[name="planId"]:enabled').waitFor();
      const selected = await page.locator('select[name="planId"] option:checked').innerText();
      assert.match(selected, offer.service === 'site' ? /Essentielle/i : /automatisation.*sur devis/i);
      assert.equal(await page.locator('html').getAttribute('lang'), 'fr');
    } else {
      assert.ok(await page.locator('#contact-form').isVisible());
      assert.equal(await page.locator('#flexweb-contact-frame').getAttribute('src'), formOrigin + '/en/');
      let form = page.frameLocator('#flexweb-contact-frame').locator('form[name="flexweb-contact"]');
      const restriction = (await bounded(framePolicy, 'contact iframe response')).match(/(?:^|;)\s*frame-ancestors\s+([^;]+)/i)?.[1];
      // Recognise the receiver's explicit origin list. For other policies the
      // actual rendered form below must prove that embedding works.
      const ancestors = restriction?.trim().split(/\s+/) || [];
      if (ancestors.length && !ancestors.some(value => value === origin || value === 'https:' || value.includes('*'))) {
        assert.equal(await bounded(frameDenial, 'browser frame-ancestors diagnostic'), 'blocked');
        blockedFrame = true;
        const fallback = page.locator('#contact-form a[href="' + formOrigin + '/en/"]');
        assert.equal(await fallback.getAttribute('target'), '_blank');
        assert.ok(await fallback.isVisible());
        await page.waitForLoadState('load');
        // The native standalone link is keyboard-operable even when the blocked
        // frame occupies most of a small viewport and cookies have been declined.
        await fallback.focus();
        const [separate] = await Promise.all([context.waitForEvent('page'), fallback.press('Enter')]);
        await separate.waitForURL(formOrigin + '/en/');
        form = separate.locator('form[name="flexweb-contact"]');
      }
      await form.locator('input[name="email"]').waitFor();
      assert.equal(await form.locator('input[name="language"]').inputValue(), 'en');
      const message = form.locator('textarea[name="message"]');
      assert.ok(await message.isVisible());
      if (!blockedFrame) {
        const box = await settledBox(page, message);
        const frame = await page.locator('#flexweb-contact-frame').boundingBox();
        assert.ok(box && frame && box.height > 0);
        const top = Math.max(box.y, frame.y, 0);
        const bottom = Math.min(box.y + box.height, frame.y + frame.height, viewport.height);
        messageViews.push({width:viewport.width, y:Math.round(box.y), visible:bottom > top,
          whole:box.y >= top - 1 && box.y + box.height <= bottom + 1});
      }
      const topic = form.locator('select[name="topic"]');
      assert.equal(await topic.inputValue(), 'general');
      assert.equal(await topic.locator('option[value="quote"]').innerText(), 'Request a quote');
    }
    if (state !== 'nojs') {
      assert.equal(records.length, 1, path + ' click observation');
      assert.equal(records[0].href, target);
      assert.ok(!JSON.stringify(records[0]).includes(marker));
      const events = records[0].events;
      if (state === 'accepted') {
        assert.deepEqual(events.map(event => event.name), [useQuote ? 'quote_click' : 'contact_form_click']);
        assert.equal(events[0].fields.service_type, offer.service);
        assert.equal(events[0].fields.page_location, origin + path);
      } else {
        assert.deepEqual(events, []);
        assert.equal(records[0].attribution, null);
        assert.equal(await page.evaluate(() => sessionStorage.getItem('flexweb-acquisition-v1')), null);
      }
    }
    assert.equal(writeAttempts, 0, 'Unexpected write attempt (intercepted)');
    return blockedFrame;
  } finally {
    closing = true;
    await context.close();
  }
}

const browser = await chromium.launch();
try {
  let completed = 0;
  let blockedFrames = 0;
  for (const [family, offer] of Object.entries(families)) {
    const path = '/en/locations/' + family + '/saint-pierre-97416/';
    const html = servedOrigin ? null : await selectedFixture(path);
    for (const viewport of [{width:390,height:844}, {width:1440,height:900}]) {
      for (const state of ['nojs','accepted','refused','revoked']) {
        try { if (await verify(browser, family, html, viewport, state, false)) blockedFrames++; }
        catch (error) { throw new Error([family, viewport.width, state, 'English contact'].join(' / '), {cause:error}); }
        completed++;
      }
      if (offer.quote) {
        await verify(browser, family, html, viewport, 'accepted', true);
        completed++;
      }
      console.log(family, viewport.width, 'checked');
    }
  }
  console.log(completed + ' native journeys checked (' + (servedOrigin ? 'served by ' + origin : 'local transform') + '); forms never submitted.');
  for (const width of [390, 1440]) {
    const views = messageViews.filter(view => view.width === width);
    if (views.length) console.log(width + 'px, first view of embedded message field: ' +
      views.filter(view => view.visible).length + '/' + views.length + ' visible, ' +
      views.filter(view => view.whole).length + ' fully visible, top ' +
      Math.min(...views.map(view => view.y)) + '–' + Math.max(...views.map(view => view.y)) + 'px.');
  }
  assert.equal(blockedFrames, 0, blockedFrames + ' embedded forms were blocked by frame-ancestors. Their standalone fallback worked.');
} finally { await browser.close(); }
