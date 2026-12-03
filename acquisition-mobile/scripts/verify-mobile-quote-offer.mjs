import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {priceTiers} from '../src/data/pricing.mjs';
import {applyMobileQuoteOffer} from './quote.mjs';

const path = '/demarrer/application/';
const htmlPath = path + 'index.html';
const offers = priceTiers.mobile;

async function checkCase(browser, origin, files, lang, requested, index) {
  const mobile = (index + Number(lang === 'en')) % 2 === 0;
  const accepted = index % 2 === 0;
  const context = await browser.newContext({
    viewport:{width:mobile ? 390 : 1440, height:900}, serviceWorkers:'block',
  });
  try {
    const submissions = [];
    await context.addCookies([{name:'fw_reading_language',value:lang,url:origin}]);
    await context.addInitScript(allowed => {
      localStorage.setItem('flex-web-cookie-consent', allowed ? 'accepted' : 'rejected');
      window.oaiq = (method, name) => {
        if (method === 'measure' && name === 'lead_created') sessionStorage.setItem('test-lead','1');
      };
    }, accepted);
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      if (request.method() === 'POST' && url.pathname === '/api/automation/intake') {
        submissions.push(request.postDataJSON());
        return route.fulfill({json:{ok:true}});
      }
      if (!['GET','HEAD'].includes(request.method())) return route.abort();
      if (url.pathname === '/api/langue/') return route.fulfill({json:{language:lang}});
      if (url.pathname.startsWith('/api/')) return route.abort();
      if (url.pathname === '/espace-projet/') return route.fulfill({contentType:'text/html',body:'<title>Confirmation locale</title>'});
      const file = files.get(url.pathname === path ? htmlPath : url.pathname);
      if (file) return route.fulfill({contentType:url.pathname === path ? 'text/html' : url.pathname.endsWith('.json') ? 'application/json' : 'text/javascript',body:file});
      return route.continue();
    });
    const page = await context.newPage();
    const url = new URL(path, origin);
    if (requested !== null) url.searchParams.set('offre',requested);
    await page.goto(url.href, {waitUntil:'domcontentloaded'});
    const form = page.locator('form.flow-card');
    const select = form.locator('select[name=applicationTier]');
    await page.waitForSelector('astro-island:not([ssr]) fieldset:not([disabled]) select[name=applicationTier]');
    const expected = offers.find(o => o.id === requested) ?? offers[0];
    async function checkPrice(offer, language) {
      assert.equal(await select.inputValue(), offer.id);
      await page.waitForFunction(({id, price}) => {
        const panel = document.querySelector('aside.quote-offers');
        const node = panel ? panel.querySelector(`[data-tier="${id}"][aria-current="true"] .quote-offer-price`)
          : document.querySelector('.flow-aside .flow-price');
        return node?.textContent.replace(/\s+/g, ' ').trim() === price;
      }, {id:offer.id, price:offer.price[language]});
      assert.match(await select.locator('option:checked').innerText(), new RegExp(offer.name[language]));
    }
    await checkPrice(expected, lang);
    await form.locator('[name=contactName]').fill('Test local');
    await form.locator('[name=email]').fill('test@example.invalid');
    await form.locator('[name=phone]').fill('0100000000');
    await form.locator('[name=message]').fill('Vérification locale du devis pour une application.');
    let selected = expected;
    if (requested === 'premium') {
      selected = offers.find(o => o.id === 'business');
      await select.selectOption(selected.id);
      await checkPrice(selected, lang);
      const next = lang === 'en' ? 'fr' : 'en';
      await page.locator('[data-fw-language="'+next+'"]:visible').first().click();
      await checkPrice(selected,next);
      assert.equal(await form.locator('[name=contactName]').inputValue(),'Test local');
    }
    await form.locator('button[type=submit]').click();
    await page.waitForURL(u => u.pathname === '/espace-projet/');
    assert.equal(submissions.length,1);
    const [request] = submissions;
    assert.equal(request.publicQuote.service,'application');
    assert.equal(request.applicationTier,selected.id);
    assert.equal(request.planId,'achat');
    assert.ok(request.message.replace(/\s+/g,' ').includes(selected.price.fr));
    assert.equal(await page.evaluate(() => sessionStorage.getItem('test-lead')), accepted ? '1' : null);
  } finally { await context.close(); }
}

export async function verifyMobileQuoteOffers(origin, files = new Map()) {
  const browser = await chromium.launch();
  try {
    const inputs = [...offers.map(o => o.id), null, 'inconnue'];
    await Promise.all(['fr','en'].map(async lang => {
      for (const [index, requested] of inputs.entries()) await checkCase(browser, origin, files, lang, requested, index);
    }));
  } finally { await browser.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const origin = new URL(process.argv[2]).origin;
  const read = async path => {
    const response = await fetch(origin + path);
    assert.equal(response.status,200,path);
    return response.text();
  };
  const files = process.argv.includes('--local-patch') ? await applyMobileQuoteOffer(htmlPath, await read(path), read) : new Map();
  await verifyMobileQuoteOffers(origin, files);
  console.log('10 parcours FR/EN vérifiés, dont choix manuel, budget, consentement et envoi simulé.');
}
