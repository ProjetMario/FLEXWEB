import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {assistantRoutes, ASSET_PATH, assetBytes, applyOfferAssistant} from './ui.mjs';
import {priceTiers} from '../src/data/pricing.mjs';
import offerIntakeBrief from '../../netlify/edge-functions/offer-intake-brief.js';

const origin = new URL(process.argv[2]).origin;
const localPreview = process.argv.includes('--local');
const cases = {
  '/creation-site-internet/': ['site', 'launch', 'business'],
  '/creation-application-mobile/': ['application', 'integrate', 'individual'],
  '/pricing/': ['site', 'grow', 'individual'],
  '/en/websites/': ['site', 'integrate', 'business'],
  '/en/applications/': ['application', 'grow', 'business'],
  '/en/pricing/': ['application', 'launch', 'individual'],
};
assert.deepEqual([...assistantRoutes].sort(), Object.keys(cases).sort());

async function verify(browser, [path, [service, scope, audience]], index) {
  const lang = path.startsWith('/en/') ? 'en' : 'fr';
  const tier = {launch:'essentielle', grow:'business', integrate:'premium'}[scope];
  const prices = priceTiers[service === 'site' ? 'web' : 'mobile'];
  const price = prices.find(o => o.id === tier).price[lang];
  const context = await browser.newContext({locale:'fr-FR', serviceWorkers:'block',
    viewport: {width: index % 2 ? 390 : 1280, height: 900}});
  try {
    // Fresh tab, no reading cookie. No request that can record a real lead leaves the browser.
    const received = [];
    const forwarded = [];
    await context.addInitScript(() => localStorage.setItem('flex-web-cookie-consent','rejected'));
    await context.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin !== origin) return route.abort();
      if (req.method() === 'POST' && url.pathname === '/api/automation/intake') {
        received.push(req.postDataJSON());
        const headers = await req.allHeaders();
        assert.equal(headers.referer, undefined, 'Le formulaire protège le référent');
        const incoming = new Request(req.url(), {method:'POST',headers,body:req.postData()});
        await offerIntakeBrief(incoming, {next:async modified => {
          forwarded.push(await modified.json());
          return new Response(null, {status:204});
        }});
        return route.fulfill({status:422,json:{error:'Simulation locale'}});
      }
      if (!['GET','HEAD'].includes(req.method())) return route.abort();
      if (url.pathname === '/api/langue/') return route.fulfill({json:{language:'fr'}});
      if (url.pathname.startsWith('/api/')) return route.abort();
      if (localPreview && ['/demarrer/', '/demarrer/application/'].includes(url.pathname)) {
        const base = await route.fetch();
        const raw = await base.body();
        const downstream = () => new Response(raw, {status:base.status(),headers:base.headers()});
        const binding = await offerIntakeBrief(new Request(url, {headers:await req.allHeaders()}), {next:downstream});
        if (!binding) return route.fulfill({response:base,body:raw});
        return route.fulfill({response:base,headers:Object.fromEntries(binding.headers),body:raw});
      }
      if (localPreview && url.pathname === ASSET_PATH)
        return route.fulfill({contentType:'text/javascript', body:assetBytes});
      if (localPreview && url.pathname === path) {
        const original = await route.fetch();
        return route.fulfill({response:original,body:applyOfferAssistant(await original.text(), path)});
      }
      return route.continue();
    });
    const page = await context.newPage();
    await page.goto(origin + path, {waitUntil:'domcontentloaded'});
    const root = page.locator('[data-offer-assistant]');
    const questions = root.locator('[data-assistant-questions]');
    await root.locator('summary').click();
    await questions.waitFor({state:'visible'});
    const choose = async (name, value) => {
      const radio = questions.locator('input[name="'+name+'"][value="'+value+'"]');
      // Accessible labels are the click targets even when the native control is visually hidden.
      await radio.evaluate(el => el.labels[0].click());
      assert.ok(await radio.isChecked());
    };
    await choose('service',service);
    await choose('audience',audience);
    await choose('scope',scope === 'grow' ? 'launch' : 'grow');
    await questions.locator('button[type=submit]').click();
    await root.locator('[data-assistant-edit]').click();
    await choose('scope',scope);
    await questions.locator('button[type=submit]').click();
    assert.ok((await root.locator('[data-assistant-offer]').innerText()).includes(price), path);
    assert.equal(received.length, 0);
    await root.locator('[data-assistant-quote]').click();
    const destination = service === 'site' ? '/demarrer/' : '/demarrer/application/';
    await page.waitForURL(u => u.pathname === destination);
    const form = page.locator('astro-island:not([ssr]) form.flow-card');
    const tierField = form.locator('select[name='+ (service === 'site' ? 'planId' : 'applicationTier') +']');
    await tierField.waitFor();
    await page.waitForFunction(language => document.documentElement.lang.split('-')[0] === language, lang);
    await page.waitForFunction(expected => document.querySelector('form.flow-card select[name='+expected.field+']')?.value === expected.tier,
      {field:service === 'site' ? 'planId' : 'applicationTier',tier});
    await form.locator('select[name=clientType]').selectOption(audience === 'individual' ? 'particulier' : 'pro');
    await form.locator('[name=contactName]').fill('Simulation locale');
    await form.locator('[name=email]').fill('simulation@example.invalid');
    await form.locator('[name=phone]').fill('0100000000');
    const message = 'Vérification isolée du récapitulatif et du choix final.';
    await form.locator('[name=message]').fill(message);
    const finalTier = tier === 'premium' ? 'business' : tier;
    await tierField.selectOption(finalTier);
    const done = page.waitForResponse(r => new URL(r.url()).pathname === '/api/automation/intake');
    await form.locator('button[type=submit]').click();
    await done;
    assert.equal(received.length,1);
    const [body] = received;
    assert.equal(body.publicQuote.service, service);
    if (service === 'site') {
      assert.equal(body.publicQuote.tier, {essentielle:'simple',business:'visibility',premium:'complete'}[finalTier]);
    } else {
      assert.equal(body.applicationTier,finalTier);
    }
    assert.equal(body.assistantBrief?.audience, audience);
    assert.equal(body.assistantBrief?.scope, scope);
    assert.equal(forwarded.length,1);
    const [enriched] = forwarded;
    assert.ok(enriched.message.includes(message));
    assert.ok(enriched.message.includes('Indications de l’assistant'),path);
    assert.equal(enriched.requestKey,body.requestKey);
    assert.equal(enriched.assistantBrief,undefined);
    console.log(path, lang, finalTier, 'OK');
  } finally { await context.close(); }
}
const browser = await chromium.launch();
try {
  const all = Object.entries(cases);
  for (let i = 0; i < all.length; i += 2)
    await Promise.all(all.slice(i,i+2).map((item,j) => verify(browser,item,i+j)));
} finally { await browser.close(); }
