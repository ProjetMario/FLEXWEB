import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {applyTerritorialWebsiteQuotes, territorialWebsiteRoutes, prepareWebsiteNavigationAsset, websiteNavigationAssetPath} from './cited-website-quotes.mjs';
import {websiteQuote, websiteTiers, websiteTierQuote, websiteQuoteRevisionFor} from '../src/data/cited-website-quotes.mjs';

const names = ['Essentielle','Business','Premium'];
const labels = ['Essentielle 299 € TTC', 'Business 590 € TTC', 'Premium à partir de 990 € TTC'];
const tested = [
  '/creation-site-internet-vevey/', '/creation-site-internet-domancy/', '/creation-site-internet-chambery/',
  '/creation-site-internet-servoz/', '/creation-site-internet-lausanne/', '/creation-site-internet-haute-savoie/',
];
function document(route) {
  const url = 'https://flex-web.fr' + route;
  const offers = names.map((name,i) => ({
    '@type':'Offer', name, url:'https://flex-web.fr/pricing/', priceCurrency:'EUR',
    ...(i < 2 ? {price:[299,590][i]} : {}),
    priceSpecification:{'@type':'PriceSpecification', priceCurrency:'EUR', valueAddedTaxIncluded:true,
      ...(i < 2 ? {price:[299,590][i]} : {minPrice:990})},
  }));
  const service = {'@type':'Service', serviceType:'Création de site internet', url, offers};
  return '<!doctype html><html><head><link rel="canonical" href="' + url + '"><script type="application/ld+json">' + JSON.stringify({'@graph':[service]}) + '</script></head><body><astro-island opts="Navbar" component-url="/_astro/Navigation.lE17ow59.js" component-export="default" client="load"><nav><a href="/demarrer/?service=automation">Devis gratuit</a></nav></astro-island><main><p>Trois formules pour créer votre site : ' + labels.map(label => '<strong>' + label + '</strong>').join(', ') + '. <strong>49 € TTC/mois en option</strong></p><a href="/demarrer/?service=automation">Voir l’automatisation</a></main></body></html>';
}

test('the 228 verified paths are unique and backed by published geographic sources', () => {
  assert.equal(territorialWebsiteRoutes.length, 228);
  assert.deepEqual(territorialWebsiteRoutes, [...new Set(territorialWebsiteRoutes)].sort());
  const original = [];
  for (const route of territorialWebsiteRoutes) {
    assert.match(route, /^\/creation-site-internet-(?!pas-cher\/)[a-z0-9-]+\/$/);
    const slug = route.slice(1,-1);
    const md = readFileSync(new URL('../../src/content/locations/' + slug + '.md', import.meta.url), 'utf8');
    assert.match(md, /^isDraft: false$/m, route);
    assert.ok(md.includes('slug: "' + slug + '"'), route);
    const date = websiteQuoteRevisionFor(route);
    if (date === '2026-12-02') original.push(route);
    else assert.equal(date, '2026-12-03', route);
  }
  assert.deepEqual(original, ['/creation-site-internet-domancy/', '/creation-site-internet-vevey/']);
});

for (const route of tested) {
  test(route, () => {
    const html = document(route);
    const result = applyTerritorialWebsiteQuotes(html, route);
    assert.equal(applyTerritorialWebsiteQuotes(result, route), result);
    assert.ok(result.includes('component-url="' + websiteNavigationAssetPath + '"'));
    assert.ok(result.includes('<a href="' + websiteQuote + '">Devis gratuit'));
    assert.ok(result.includes('<style data-cited-quote-menu>'));
    assert.ok(result.includes('<a href="/demarrer/?service=automation">Voir l’automatisation</a>'));
    for (const [i,tier] of websiteTiers.entries()) {
      assert.ok(result.includes('href="' + websiteTierQuote(tier).replace('&','&amp;') + '"><strong>' + labels[i] + '</strong></a>'));
      assert.ok(result.includes('"url":"https://flex-web.fr' + websiteTierQuote(tier) + '"'));
    }
    assert.ok(result.includes('<strong>49 € TTC/mois en option</strong>'));
    assert.throws(() => applyTerritorialWebsiteQuotes(html.replace(labels[0],'Autre montant'), route), /Expected original price/);
    assert.throws(() => applyTerritorialWebsiteQuotes(html.replace('"minPrice":990','"price":990'), route), /price specification/);
    assert.throws(() => applyTerritorialWebsiteQuotes(html.replace('Création de site internet','Application mobile'), route), /service type/);
    assert.throws(() => applyTerritorialWebsiteQuotes(html.replace('https://flex-web.fr' + route, 'https://example.org/'), route), /Wrong local page/);
  });
}
test('An unrelated page or bundle remains protected', () => {
  for (const path of ['/', '/creation-site-internet-pas-cher/', '/creation-site-internet-nouvelle-commune/', '/creation-application-mobile-vevey/', '/contact/', '/demarrer/']) {
    assert.equal(applyTerritorialWebsiteQuotes('example', path), 'example');
    assert.throws(() => websiteQuoteRevisionFor(path), /Unknown territorial/);
  }
  assert.throws(() => prepareWebsiteNavigationAsset(Buffer.from('example')), /bundle has changed/);
});
