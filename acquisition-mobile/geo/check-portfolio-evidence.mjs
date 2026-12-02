import assert from 'node:assert/strict';
import {chromium, devices} from 'playwright';

const origin = new URL(process.argv[2]).origin;
const canonicalOrigin = 'https://flex-web.fr';
const deployPreview = /^https:\/\/[a-f0-9]{24}--flex-webb\.netlify\.app$/.test(origin);
const portfolio = '/realisations/';
const webCase = '/realisations/foot-nation/';
const mobileCase = '/realisations/footnation/';
const offer = '/creation-application-mobile/';
const quote = '/demarrer/application/';
const contactAssets = new Set(['formulaire-contact', 'apercu-formulaire-langues'].flatMap(branch =>
  ['site-contacts.js', 'call-options.js', 'call-options.css'].map(file => 'https://' + branch + '--flex-webb.netlify.app/' + file),
));
const normalise = text => text.replace(/\s+/gu, ' ').trim();

async function checkPage(page, response, path, host = origin) {
  assert.equal(response?.status(), 200, path);
  assert.equal(page.url(), host + path);
  assert.equal(await page.locator('h1:visible').count(), 1, path);
  if (path !== quote) {
    const canonical = page.locator('head link[rel="canonical"]');
    assert.equal(await canonical.count(), 1, path);
    assert.equal(await canonical.getAttribute('href'), canonicalOrigin + path);
  }
}

async function follow(page, scope, path) {
  const link = scope.locator('a[href="' + path + '"]:visible').first();
  assert.ok(await link.count(), 'Lien introuvable vers ' + path + ' sur ' + page.url());
  const [response] = await Promise.all([
    page.waitForNavigation({waitUntil:'domcontentloaded'}),
    link.click(),
  ]);
  await checkPage(page, response, path);
}

async function checkAppleLink(scope) {
  const links = await scope.locator('a[href^="https://apps.apple.com/fr/"]:visible').evaluateAll(
    anchors => anchors.map(anchor => new URL(anchor.href).pathname),
  );
  assert.ok(links.some(path => /^\/fr\/app\/[^/]+\/id6803557829\/?$/.test(path)), 'Fiche App Store française de FootNation manquante');
}

async function webFaq(page) {
  const schemas = await page.locator('script[type="application/ld+json"]').evaluateAll(scripts =>
    scripts.flatMap(script => {
      const data = JSON.parse(script.textContent);
      return data['@graph'] ?? [data].flat();
    }).filter(node => node['@type'] === 'FAQPage'),
  );
  assert.equal(schemas.length, 1, 'Une FAQPage attendue sur la fiche web');
  const expected = schemas[0].mainEntity.map(q => [normalise(q.name), normalise(q.acceptedAnswer.text)]);
  const questions = page.locator('main #questions details');
  assert.ok(await questions.count(), 'Questions publiques manquantes');
  const displayed = [];
  for (const detail of await questions.all()) {
    if (await detail.getAttribute('open') === null) await detail.locator('summary').click();
    const question = await detail.locator('summary').innerText();
    const answer = await detail.locator('p:visible').allInnerTexts();
    displayed.push([normalise(question), normalise(answer.join(' '))]);
  }
  assert.deepEqual(displayed, expected, 'Le texte des questions et réponses doit correspondre au JSON-LD');
  const detail = questions.filter({has:page.locator('summary', {hasText:/Foot\s?Nation/i})});
  assert.equal(await detail.count(), 1, 'Question FootNation pour iPhone et iPad');
  const answer = (await detail.locator('p:visible').allInnerTexts()).join(' ');
  assert.match(answer, /iPhone/i);
  assert.match(answer, /iPad/i);
  assert.match(answer, /FLEX IMMO/);
  await checkAppleLink(detail);
  return detail;
}

async function verify(browser, device, javaScriptEnabled) {
  const context = await browser.newContext({...devices[device], locale:'fr-FR', javaScriptEnabled, serviceWorkers:'block'});
  try {
    const readOrigins = new Set([origin]);
    if (deployPreview && !javaScriptEnabled) readOrigins.add(canonicalOrigin);
    await context.addCookies([...readOrigins].map(url => ({name:'fw_reading_language', value:'fr', url})));
    await context.addInitScript(() => localStorage.setItem('flex-web-cookie-consent', 'refused'));
    await context.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      const local = readOrigins.has(url.origin) && !/^\/(?:api|\.netlify)\//.test(url.pathname);
      // Flex-Web serves its no-JS phone fallback CSS from its own contact branch.
      if (request.method() === 'GET' && (local || contactAssets.has(url.href))) return route.continue();
      return route.abort();
    });

    const page = await context.newPage();
    const main = page.locator('main');
    const portfolioCard = main.locator('article').filter({has:page.locator('a[href="' + webCase + '"]')});
    await checkPage(page, await page.goto(origin + portfolio), portfolio);
    await follow(page, portfolioCard, mobileCase);
    await checkAppleLink(main);
    await follow(page, main, quote);
    const submit = page.locator('form button[type="submit"]');
    const phone = page.locator('a[href="tel:+33757830262"]');
    await submit.waitFor();
    if (javaScriptEnabled) {
      await page.waitForFunction(() => document.querySelector('form button[type="submit"]')?.matches(':enabled'));
      if (deployPreview || origin === canonicalOrigin) await phone.filter({visible:true}).first().waitFor();
    } else if (deployPreview && await phone.count() === 0) {
      // Netlify previews inject only CSS/JS, whereas flex-web.fr also injects the noscript phone markup.
      assert.equal(await page.locator('link[href="https://apercu-formulaire-langues--flex-webb.netlify.app/call-options.css"]').count(), 1);
    } else {
      await phone.filter({visible:true}).first().waitFor();
    }
    assert.equal(await submit.isEnabled(), javaScriptEnabled, 'Disponibilité du formulaire');

    await checkPage(page, await page.goto(origin + portfolio), portfolio);
    await follow(page, portfolioCard, webCase);
    const proof = await webFaq(page);
    await follow(page, proof, mobileCase);
    await follow(page, main, offer);
    await follow(page, main, quote);
    if (deployPreview && !javaScriptEnabled) {
      await checkPage(page, await page.goto(canonicalOrigin + quote), quote, canonicalOrigin);
      await phone.filter({visible:true}).first().waitFor();
      assert.equal(await submit.isEnabled(), false);
      console.log(device + ' · lien d’appel sans JavaScript vérifié sur flex-web.fr');
    }
    console.log(device + ' · JavaScript ' + (javaScriptEnabled ? 'activé' : 'désactivé') + ' · parcours vérifiés');
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch();
try {
  for (const device of ['Desktop Chrome', 'Pixel 7']) {
    await Promise.all([true, false].map(js => verify(browser, device, js)));
  }
} finally {
  await browser.close();
}
