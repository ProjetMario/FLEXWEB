import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

// Use --local-reader before publishing. With no flag every asset is served by the live site.
const [origin = 'https://flex-web.fr', mode] = process.argv.slice(2);
assert.match(origin, /^https:\/\/(?:flex-web\.fr|[a-f0-9]{24}--flex-webb\.netlify\.app)$/);
assert.ok(mode === undefined || mode === '--local-reader');
const reader = mode && await readFile(new URL('../../public/language-assets/reader.mjs', import.meta.url));
const receivers = new Set([
  'https://formulaire-contact--flex-webb.netlify.app',
  'https://apercu-formulaire-langues--flex-webb.netlify.app',
]);
const browser = await chromium.launch();
const values = {
  name: 'Essai local',
  email: 'essai@example.invalid',
  topic: 'quote',
  message: 'Brouillon de contrôle qui reste dans le navigateur.',
};

function gate() {
  let open;
  const done = new Promise(resolve => { open = resolve; });
  return {done, open};
}

async function choose(page, lang) {
  const control = page.locator('[data-fw-language="' + lang + '"]:visible').first();
  await control.focus();
  await control.press('Enter');
}

async function scenario(mobile, path, trigger) {
  const ctx = await browser.newContext({
    serviceWorkers:'block',
    viewport:mobile ? {width:390,height:844} : {width:1440,height:900},
    isMobile:mobile, hasTouch:mobile,
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(18000);
  const frameGate = gate(), countryGate = gate();
  const target = origin + path + '?source=verification#formulaire';
  const source = path === '/contact/' ? 'fr' : 'en';
  const other = source === 'fr' ? 'en' : 'fr';
  const automatic = trigger === 'geo';
  const delayed = trigger !== 'ready';
  let frameHeld = false, readerServed = false;
  if (!delayed) frameGate.open();
  if (!automatic) countryGate.open();
  try {
    await ctx.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (!['GET','HEAD'].includes(request.method())) return route.abort();
      if (url.origin !== origin && !receivers.has(url.origin)) return route.abort();
      if (url.origin === origin && url.pathname === '/language-assets/reader.mjs' && reader) {
        readerServed = true;
        return route.fulfill({body:reader,contentType:'text/javascript'});
      }
      if (url.origin === origin && url.pathname === '/api/langue/') {
        await countryGate.done;
        return route.fulfill({json:{language:automatic ? other : source}});
      }
      if (receivers.has(url.origin) && url.pathname === '/frame.mjs') {
        frameHeld = true;
        await frameGate.done;
      }
      return route.continue();
    });
    await page.addInitScript(() => {
      if (window === window.top) {
        window.addEventListener('message', event => {
          const frame = document.getElementById('flexweb-contact-frame');
          if (frame?.contentWindow === event.source && event.data?.type === 'flexweb:contact-ready')
            window.__contactCheckReady = true;
        });
      }
    });
    await page.goto(target, {waitUntil:'domcontentloaded'});
    await page.locator('[data-fw-language]').first().waitFor({state:'attached'});
    const iframe = page.locator('#flexweb-contact-frame');
    const form = page.frameLocator('#flexweb-contact-frame');
    const canonical = page.locator('link[rel=canonical]');
    assert.equal(await canonical.getAttribute('href'), 'https://flex-web.fr' + path);
    const seoLinks = () => page.locator('head link[rel=alternate][hreflang]').evaluateAll(
      nodes => nodes.map(n => [n.hreflang,n.href]));
    const alternates = await seoLinks();
    if (!delayed) await page.waitForFunction(() => window.__contactCheckReady);
    const parentDocument = await page.evaluateHandle(() => document);
    const frameDocument = await form.locator('html').evaluateHandle(n => n.ownerDocument);
    const originalIframe = await iframe.elementHandle();
    for (const [name, value] of Object.entries(values)) {
      const field = form.locator('[name="' + name + '"]');
      if (name === 'topic') await field.selectOption(value);
      else await field.fill(value);
    }
    await form.locator('[name=consent]').check();
    assert.ok(frameHeld, 'The real frame module was requested');
    if (delayed) assert.ok(!await page.evaluate(() => window.__contactCheckReady));
    if (automatic) countryGate.open();
    else await choose(page, other);
    const htmlIn = lang => page.locator('html[lang|="' + lang + '"]').waitFor({state:'attached'});
    await htmlIn(other);
    assert.equal(page.url(), target, 'The contact draft must stay at its original address');
    frameGate.open();
    for (const lang of [other,source]) {
      if (lang === source) await choose(page, source);
      await htmlIn(lang);
      await form.locator('html[lang="' + lang + '"]').waitFor({state:'attached'});
      assert.ok(await parentDocument.evaluate(doc => doc === document));
      assert.ok(await originalIframe.evaluate(el => el === document.getElementById('flexweb-contact-frame')));
      assert.ok(await frameDocument.evaluate(doc => doc === document));
      assert.equal(page.url(), target);
      assert.equal(await canonical.getAttribute('href'), 'https://flex-web.fr' + path);
      assert.deepEqual(await seoLinks(), alternates);
      assert.equal(await form.locator('[name=language]').inputValue(),lang);
      assert.equal(await form.locator('label[for=fw-contact-topic]').innerText(),lang === 'fr' ? 'Sujet' : 'Subject');
      for (const [name,value] of Object.entries(values))
        assert.equal(await form.locator('[name="' + name + '"]').inputValue(),value,name);
      assert.ok(await form.locator('[name=consent]').isChecked());
    }
    assert.equal(readerServed, Boolean(reader));
    console.log('OK',mobile ? 'mobile' : 'ordinateur',path,trigger);
  } finally {
    countryGate.open();
    frameGate.open();
    await ctx.close();
  }
}

try {
  for (const mobile of [false,true]) {
    for (const path of ['/contact/','/en/contact/']) {
      await scenario(mobile,path,'before-ready');
      await scenario(mobile,path,'ready');
    }
    await scenario(mobile,'/contact/','geo');
  }
} finally {
  await browser.close();
}
