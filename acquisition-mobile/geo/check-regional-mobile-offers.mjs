import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {localPaths} from '../scripts/baseline.mjs';
import {priceTiers} from '../src/data/pricing.mjs';

const production = 'https://flex-web.fr';
const target = process.argv[2];
assert.ok(process.argv.length === 3 && /^https:\/\/(?:flex-web\.fr|[0-9a-f]{24}--flex-webb\.netlify\.app)\/?$/.test(target),
  'Pass the immutable Flex-Web Netlify origin or its public production origin');
const origin = new URL(target).origin;
const quote = '/demarrer/application/';
const budgets = '#budgets-application-mobile';
const consentKey = 'flex-web-cookie-consent';
const plans = priceTiers.mobile;
const offerLink = id => quote + '?offre=' + id;
const normalize = text => text.replace(/\s+/gu, ' ').trim();

// Parse the response HTML separately so that the reader or hydration cannot
// conceal a missing offer, canonical link or FAQ in the published document.
async function checkDocument(page, response, route) {
  assert.equal(response.status(), 200, route);
  assert.equal(response.url(), origin + route);
  if (origin === production) assert.doesNotMatch(response.headers()['x-robots-tag'] || '', /noindex|\bnone\b/i);
  const html = await response.text();
  const details = await page.evaluate(({html, budgets}) => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const block = doc.querySelector(budgets);
    const schema = [...doc.querySelectorAll('script[type="application/ld+json"]')].flatMap(script => {
      const json = JSON.parse(script.textContent);
      return json['@graph'] || [json];
    });
    const questions = [...doc.querySelectorAll('main details')].map(entry => {
      const heading = entry.querySelector('summary')?.cloneNode(true);
      heading?.querySelectorAll('[aria-hidden="true"]').forEach(hidden => hidden.remove());
      return [heading?.textContent.trim(), entry.querySelector('p')?.textContent.trim()];
    });
    return {
      canonical:[...doc.querySelectorAll('link[rel=canonical]')].map(link => link.getAttribute('href')),
      robots:[...doc.querySelectorAll('meta[name=robots],meta[name=googlebot],meta[name=bingbot]')].map(meta => meta.content).join(','),
      h1:[...doc.querySelectorAll('h1')].map(h => h.textContent.trim()),
      section:block?.textContent || '',
      actions:[...block?.querySelectorAll('a[data-conversion-event="quote_click"][data-conversion-service="application"]') || []].map(link => link.getAttribute('href')),
      primary:doc.querySelector('main aside a[data-conversion-event="quote_click"]')?.getAttribute('href'),
      questions,
      faq:schema.filter(node => node['@type'] === 'FAQPage').flatMap(node => node.mainEntity.map(q => [q.name, q.acceptedAnswer.text])),
      offers:schema.filter(node => node['@type'] === 'Service').flatMap(node => node.offers || []),
    };
  }, {html, budgets});
  assert.deepEqual(details.canonical, [production + route]);
  assert.doesNotMatch(details.robots, /noindex|\bnone\b/i);
  assert.equal(details.h1.length, 1);
  assert.match(details.h1[0], /application mobile/i);
  assert.deepEqual(details.actions, plans.map(tier => offerLink(tier.id)), route);
  assert.equal(details.primary, quote);
  for (const tier of plans) {
    assert.ok(normalize(details.section).includes(tier.price.fr), route + ' ' + tier.id);
  }
  const questions = details.questions.map(pair => pair.map(normalize));
  const faq = details.faq.map(pair => pair.map(normalize));
  assert.ok(faq.length > 0);
  for (const [question, answer] of faq) {
    assert.ok(questions.some(([q, a]) => q === question && a === answer), 'FAQ differs from visible HTML: ' + question);
  }
  const budgetFaq = faq.find(([question]) => /prix|budget|combien coûte/i.test(question));
  assert.ok(budgetFaq, 'Missing price FAQ');
  assert.ok(['1 990', '4 990', '9 990'].every(amount => budgetFaq[1].includes(amount)), 'Incomplete price FAQ');
  assert.deepEqual(details.offers.map(offer => offer.url), plans.map(tier => production + offerLink(tier.id)));
  for (const [index, tier] of plans.entries()) {
    const offer = details.offers[index];
    assert.equal(offer.name, tier.name.fr);
    assert.equal(offer.priceSpecification.priceCurrency, 'EUR');
    assert.equal(offer.priceSpecification.valueAddedTaxIncluded, true);
    assert.equal(offer.priceSpecification.minPrice, tier.min);
    assert.equal(offer.priceSpecification.maxPrice, tier.max);
    assert.ok(offer.description.includes(tier.price.fr));
  }
}

async function checkHeader(page, mobile) {
  const nav = page.locator('astro-island:not([ssr]) > nav').first();
  await nav.waitFor();
  if (mobile) await nav.getByRole('button', {name:/ouvrir le menu|open (?:the )?menu/i}).click();
  const action = nav.locator('a[href^="/demarrer/"]:visible');
  await action.first().waitFor();
  assert.equal(await action.count(), 1);
  assert.equal(await action.getAttribute('href'), quote, 'The hydrated header offers a different service');
  if (mobile) await nav.getByRole('button', {name:/fermer le menu|close (?:the )?menu/i}).click();
}

async function checkJourney(browser, route, index) {
  const mobile = index % 2 === 0;
  const language = index % 2 === 1 || index === 6 ? 'en' : 'fr';
  const consent = index % 3 === 0 ? 'accepted' : 'refused';
  const tier = plans[index % plans.length];
  const width = mobile ? 390 : 1440;
  const context = await browser.newContext({viewport:{width, height:900}, locale:'fr-FR', serviceWorkers:'block', reducedMotion:'reduce'});
  const writes = [];
  try {
    await context.addCookies([{name:'fw_reading_language', value:'fr', url:origin}]);
    await context.routeWebSocket('**/*', socket => socket.close());
    await context.route('**/*', route => {
      const req = route.request();
      const url = new URL(req.url());
      if (!['GET', 'HEAD'].includes(req.method())) writes.push([req.method(), url.pathname]);
      if (!['GET', 'HEAD'].includes(req.method()) || url.origin !== origin || /^\/(?:api|admin|\.netlify|espace-projet)(?:\/|$)/.test(url.pathname)) return route.abort();
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const response = await page.goto(origin + route, {waitUntil:'domcontentloaded'});
    await checkDocument(page, response, route);
    const decision = consent === 'accepted' ? /^J.accepte$/i : /^Je refuse$/i;
    await page.getByRole('button', {name:decision}).click();
    await page.waitForFunction(([key, value]) => localStorage.getItem(key) === value, [consentKey, consent]);
    const frenchSection = normalize(await page.locator(budgets).innerText());
    for (const offer of plans) assert.ok(frenchSection.includes(offer.price.fr), route + ' ' + offer.id + ' fr');
    // Each route has a separate English dictionary. Check all seven, even when
    // this case continues through the French quote form after switching back.
    await page.locator('[data-fw-language="en"]:visible').first().click();
    await page.waitForFunction(() => document.documentElement.lang.split('-')[0] === 'en');
    assert.equal(page.url(), origin + route);
    const englishSection = normalize(await page.locator(budgets).innerText());
    for (const offer of plans) assert.ok(englishSection.includes(offer.price.en), route + ' ' + offer.id + ' en');
    if (language === 'fr') {
      await page.locator('[data-fw-language="fr"]:visible').first().click();
      await page.waitForFunction(() => document.documentElement.lang.split('-')[0] === 'fr');
      assert.equal(normalize(await page.locator(budgets).innerText()), frenchSection);
    }
    await checkHeader(page, mobile);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), route + ' overflows');
    const link = page.locator(budgets + ' a[href="' + offerLink(tier.id) + '"]');
    await link.scrollIntoViewIfNeeded();
    const box = await link.boundingBox();
    assert.ok(box && box.width > 0 && box.x >= -1 && box.x + box.width <= width + 1, 'Offer call to action is clipped');
    const [destination] = await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}), link.click()]);
    assert.equal(destination.status(), 200);
    assert.equal(page.url(), origin + offerLink(tier.id));
    const selector = page.locator('form select[name="applicationTier"]:enabled');
    await selector.waitFor();
    await page.waitForFunction(({id, price}) => document.querySelector('select[name="applicationTier"]')?.value === id &&
      document.querySelector('.flow-price')?.textContent.replace(/\s+/gu, ' ').trim() === price, {id:tier.id, price:tier.price[language]});
    assert.ok((await selector.locator('option:checked').innerText()).includes(tier.name[language]));
    assert.equal(await page.evaluate(key => localStorage.getItem(key), consentKey), consent);
    assert.deepEqual(writes, [], 'Unexpected write blocked');
    console.log(route, width + 'px', language, tier.id, consent, 'OK');
  } finally { await context.close(); }
}

const browser = await chromium.launch();
try {
  assert.equal(localPaths.length, 7);
  for (const [index, path] of localPaths.entries()) {
    try { await checkJourney(browser, path, index); }
    catch (error) { throw new Error('Regional mobile offer test: ' + path, {cause:error}); }
  }
} finally { await browser.close(); }
