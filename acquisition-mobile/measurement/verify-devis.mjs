import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {addQuoteDiscovery} from '../scripts/quote.mjs';

// Only GET requests to public assets are allowed. Intake is always intercepted.
const [target, mode] = process.argv.slice(2);
const origin = new URL(target).origin;
const overrides = new Map();
if (mode === '--build-from-production') {
  assert.equal(origin, 'https://flex-web.fr');
  const read = async path => {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path);
    return Buffer.from(await response.arrayBuffer());
  };
  for (const route of ['/demarrer/', '/demarrer/application/']) {
    const htmlPath = route + 'index.html';
    for (const [path, bytes] of await addQuoteDiscovery(htmlPath, String(await read(route)), read)) {
      overrides.set(path === htmlPath ? route : path, bytes);
    }
  }
  for (const file of ['page-30b17f71757326f6', 'page-8165419bdf39dade']) {
    const path = '/language-assets/data/fr-en/' + file + '.json';
    overrides.set(path, await readFile(new URL('../../public' + path, import.meta.url)));
  }
}
const browser = await chromium.launch();
try {
  for (const service of ['site', 'application']) {
    for (const lang of ['fr', 'en']) {
      const context = await browser.newContext({viewport: {width: lang === 'fr' ? 390 : 1440, height: 900}});
      try {
        await context.addCookies([{name: 'fw_reading_language', value: lang, url: origin}]);
        await context.addInitScript(() => {
          localStorage.setItem('flex-web-cookie-consent', 'refused');
          localStorage.setItem('flex-web-openai-consent', 'refused');
        });
        const payloads = [];
        await context.route('**/*', route => {
          const req = route.request(), url = new URL(req.url());
          if (url.origin !== origin) return route.abort();
          if (url.pathname === '/api/automation/intake' && req.method() === 'POST') {
            payloads.push(req.postDataJSON());
            return route.fulfill({status: 422, json: {error: 'Local fixture'}});
          }
          if (req.method() !== 'GET' || url.pathname.startsWith('/api/')) return route.abort();
          if (overrides.has(url.pathname)) {
            const contentType = url.pathname.endsWith('.js') ? 'text/javascript' : url.pathname.endsWith('.json') ? 'application/json' : 'text/html';
            return route.fulfill({contentType, body: overrides.get(url.pathname)});
          }
          return route.continue();
        });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const path = service === 'application' ? '/demarrer/application/' : '/demarrer/';
        await page.goto(origin + path + '?utm_source=fixture');
        const form = page.locator('astro-island:not([ssr]) form.flow-card');
        await form.locator('fieldset:enabled').first().waitFor();
        const field = form.getByRole('combobox', {name: lang === 'en' ? /How did you hear about/ : /Comment avez-vous connu/});
        await field.waitFor();
        assert.equal(await field.inputValue(), '');
        assert.equal(await field.getAttribute('required'), null);
        await form.locator('[name=contactName]').fill('Local fixture');
        await form.locator('[name=email]').fill('test@example.invalid');
        await form.locator('[name=phone]').fill('0100000000');
        const need = 'A synthetic project for the local test only.';
        await form.locator('[name=message]').fill(need);
        for (const value of ['', 'claude']) {
          await field.selectOption(value);
          const received = page.waitForResponse(r => new URL(r.url()).pathname === '/api/automation/intake');
          await form.locator('button[type=submit]').click();
          await received;
          await form.getByRole('alert').waitFor();
          const data = payloads.at(-1);
          assert.equal(data.publicQuote.service, service);
          assert.equal(data.source, 'fixture');
          assert.equal(data.message.endsWith(need), true);
          assert.equal(data.message.includes('Découverte déclarée par le client : Claude.'), value !== '');
          assert.equal(Object.hasOwn(data, 'declaredSource'), false);
        }
        assert.equal(payloads[0].requestKey, payloads[1].requestKey);
        assert.deepEqual(errors, []);
        console.log(service, lang, 'OK');
      } finally { await context.close(); }
    }
  }
} finally { await browser.close(); }
