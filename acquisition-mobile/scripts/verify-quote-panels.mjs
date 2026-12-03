import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {formOrigin, previewFormOrigin} from '../language/markup.mjs';
import {priceTiers} from '../src/data/pricing.mjs';

const origin = new URL(process.argv[2]).origin;
const screenshots = process.env.QUOTE_PANEL_SCREENSHOTS;
const phone = 'a[href="tel:+33757830262"]';
const normalize = text => text.replace(/\s+/gu, ' ').trim();
const forms = [
  {family:'web', service:'site', route:'/demarrer/?service=site&offre=business', field:'planId'},
  {family:'mobile', service:'application', route:'/demarrer/application/?offre=business', field:'applicationTier'},
];

async function checkOffers(page, family, language, selection) {
  const panel = page.locator('aside.quote-offers');
  await panel.getByRole('heading', {level:2}).waitFor();
  const cards = panel.locator('.quote-offer');
  assert.deepEqual(await cards.evaluateAll(items => items.map(el => el.dataset.tier)), priceTiers[family].map(t => t.id));
  for (const tier of priceTiers[family]) {
    const card = panel.locator(`[data-tier="${tier.id}"]`);
    await card.getByText(tier.scope[language], {exact:true}).waitFor();
    assert.ok(await card.getByText(tier.name[language], {exact:true}).isVisible());
    assert.equal(normalize(await card.locator('.quote-offer-price').innerText()), tier.price[language]);
  }
  if (family === 'mobile') {
    const note = await panel.locator('.quote-offer-note').innerText();
    assert.match(note, language === 'fr' ? /application web seule.+devis.+fonctionnalités/ : /web-only app.+quote.+features/);
  }
  assert.deepEqual(await panel.locator('[aria-current="true"]').evaluateAll(nodes => nodes.map(n => n.dataset.tier)), [selection]);
}

async function checkLayout(page, width) {
  const panel = page.locator('aside.quote-offers');
  const [sidebar,form] = await Promise.all([panel.boundingBox(), page.locator('form.flow-card').boundingBox()]);
  assert.ok(sidebar && form);
  if (width > 800) assert.ok(sidebar.x >= form.x+form.width-1, 'Les offres doivent se trouver à droite du formulaire.');
  else assert.ok(sidebar.y >= form.y+form.height-1 || form.y >= sidebar.y+sidebar.height-1, 'Sur mobile, les offres doivent se lire sans recouvrir le formulaire.');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth+1), 'La page dépasse de la fenêtre.');
  assert.ok(await panel.locator('.quote-offer').evaluateAll(cards => cards.every(card => {
    const bounds = card.getBoundingClientRect();
    return bounds.width > 0 && bounds.height > 0 && bounds.left >= -1 && bounds.right <= innerWidth+1 && card.scrollWidth <= card.clientWidth+1;
  })), 'Une des offres est masquée ou coupée.');
}

async function checkForm(browser, config, width) {
  const context = await browser.newContext({viewport:{width,height:900},locale:'fr-FR',serviceWorkers:'block',reducedMotion:'reduce'});
  try {
    const receipts = [];
    await context.addCookies([{name:'fw_reading_language', value:'fr', url:origin}]);
    await context.addInitScript(() => localStorage.setItem('flex-web-cookie-consent','refused'));
    await context.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.method() === 'POST' && url.origin === origin && url.pathname === '/api/automation/intake') {
        receipts.push(request.postDataJSON());
        return route.fulfill({json:{ok:true}});
      }
      if (request.method() !== 'GET') return route.abort();
      if (url.origin !== origin) {
        const contactAsset = [formOrigin,previewFormOrigin].includes(url.origin) && ['/site-contacts.js','/call-options.js','/call-options.css'].includes(url.pathname);
        return contactAsset ? route.continue() : route.abort();
      }
      if (url.pathname === '/api/langue/') return route.fulfill({json:{language:'fr'}});
      if (url.pathname.startsWith('/api/')) return route.abort();
      if (url.pathname === '/espace-projet/') return route.fulfill({contentType:'text/html',body:'<title>Confirmation simulée</title>'});
      return route.continue();
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const navigation = await page.goto(origin+config.route, {waitUntil:'domcontentloaded'});
    assert.equal(navigation.status(),200,config.route);
    const form = page.locator('form.flow-card');
    const choice = form.locator(`[name="${config.field}"]`);
    await page.locator('astro-island:not([ssr]) fieldset:enabled').waitFor();
    assert.equal(await choice.inputValue(),'business');
    await checkOffers(page, config.family, 'fr', 'business');
    await checkLayout(page, width);
    const jump = form.locator('.quote-offers-jump');
    assert.equal(await jump.isVisible(), width <= 760);
    if (width <= 760) {
      await jump.click();
      await page.waitForURL(u => u.hash === '#comparer-offres');
      const back = page.locator('aside.quote-offers .quote-offers-return');
      await back.click();
      await page.waitForURL(u => u.hash === '#choix-formule');
      assert.equal(await choice.inputValue(),'business');
    }
    // The contact widget is enabled only on the public domain and immutable Netlify previews.
    if (new URL(origin).hostname !== '127.0.0.1' && new URL(origin).hostname !== 'localhost') {
      await form.locator(phone).waitFor({state:'visible'});
      assert.equal(await form.locator(phone).count(),1,'Le numéro est proposé une seule fois à côté du formulaire.');
      assert.equal(await page.locator('aside.quote-offers').locator(phone).count(),0,'Le numéro est dupliqué dans le comparatif.');
      assert.equal(await form.locator('.quote-offers-jump + .fw-call-option').count(),0,'Le numéro est dupliqué près du lien de comparaison.');
    }
    if (screenshots) {
      await mkdir(screenshots,{recursive:true});
      const file = join(screenshots,`${config.family}-${width}.png`);
      const panel = page.locator('aside.quote-offers');
      if (width <= 800) await panel.screenshot({path:file});
      else {
        await page.evaluate(() => window.scrollTo({top:0,behavior:'instant'}));
        await page.screenshot({path:file,fullPage:true});
      }
    }
    await choice.selectOption('premium');
    await checkOffers(page,config.family,'fr','premium');
    await form.locator('[name=contactName]').fill('Essai local');
    await page.locator('[data-fw-language="en"]:visible').first().click();
    await checkOffers(page, config.family, 'en', 'premium');
    await checkLayout(page, width);
    assert.equal(await choice.inputValue(),'premium');
    assert.equal(await form.locator('[name=contactName]').inputValue(),'Essai local');
    await form.locator('[name=email]').fill('test@example.invalid');
    await form.locator('[name=phone]').fill('0100000000');
    await form.locator('[name=message]').fill('Vérification locale du service et de la formule.');
    await form.locator('[name=declaredSource]').selectOption('chatgpt');
    await form.locator('button[type=submit]').click();
    await page.waitForURL(u => u.pathname === '/espace-projet/');
    assert.equal(receipts.length,1);
    const [receipt] = receipts;
    assert.equal(receipt.publicQuote.service,config.service);
    assert.match(receipt.message, /Découverte déclarée par le client : ChatGPT\./);
    if (config.family === 'web') {
      assert.equal(receipt.planId,'croissance');
      assert.equal(receipt.publicQuote.tier,'complete');
      assert.deepEqual(receipt.publicQuote.options,[]);
      await page.goto(origin+'/demarrer/?service=automation');
      await page.locator('astro-island:not([ssr]) fieldset:enabled').waitFor();
      assert.equal(await form.locator('[name=planId]').inputValue(),'achat');
      assert.equal(await page.locator('aside.quote-offers').count(),0,'Les budgets web et mobiles ont débordé sur le devis d’automatisation.');
      assert.ok(await page.locator('aside.flow-aside').isVisible());
    } else {
      assert.equal(receipt.planId,'achat');
      assert.equal(receipt.applicationTier,'premium');
    }
    assert.deepEqual(errors,[]);
  } finally { await context.close(); }
}

async function checkStatic(browser, config) {
  const context = await browser.newContext({javaScriptEnabled:false, serviceWorkers:'block'});
  try {
    const page = await context.newPage();
    await context.route('**/*', route => {
      const request = route.request();
      return request.method() === 'GET' && new URL(request.url()).origin === origin ? route.continue() : route.abort();
    });
    const response = await page.goto(origin+config.route, {waitUntil:'domcontentloaded'});
    assert.equal(response.status(),200);
    assert.match(await page.locator('meta[name=robots]').getAttribute('content'), /\bnoindex\b/);
    await checkOffers(page,config.family,'fr','essentielle');
  } finally { await context.close(); }
}

const browser = await chromium.launch(process.env.CHROME_BIN ? {executablePath:process.env.CHROME_BIN} : {});
try {
  await Promise.all(forms.map(config => checkStatic(browser,config)));
  for (const width of [375,1440]) {
    await Promise.all(forms.map(config => checkForm(browser,config,width)));
  }
  console.log('Devis site et application vérifiés en français et anglais sur mobile et ordinateur. Les quatre demandes de test ont été interceptées.');
} finally { await browser.close(); }
