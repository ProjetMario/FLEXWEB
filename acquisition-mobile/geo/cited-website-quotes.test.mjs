import test from 'node:test';
import assert from 'node:assert/strict';
import {applyCitedWebsiteQuotes, citedWebsiteRoutes, prepareWebsiteNavigationAsset, websiteNavigationAssetPath} from './cited-website-quotes.mjs';
import {websiteQuote, websiteTiers, websiteTierQuote} from '../src/data/cited-website-quotes.mjs';
const names = ['Essentielle','Business','Premium'];
const labels = ['Essentielle 299 € TTC', 'Business 590 € TTC', 'Premium à partir de 990 € TTC'];
function document(route) {
  const url = 'https://flex-web.fr' + route;
  const service = {'@type':'Service',url,offers:names.map(name => ({name,url:'https://flex-web.fr/pricing/'}))};
  return '<!doctype html><html><head><link rel="canonical" href="' + url + '"><script type="application/ld+json">' + JSON.stringify({'@graph':[service]}) + '</script></head><body><astro-island opts="Navbar" component-url="/_astro/Navigation.lE17ow59.js" component-export="default" client="load"><nav><a href="/demarrer/?service=automation">Devis gratuit</a></nav></astro-island><main><p>Trois formules pour créer votre site : ' + labels.map(label => '<strong>' + label + '</strong>').join(', ') + '. <strong>49 € TTC/mois en option</strong></p><a href="/demarrer/?service=automation">Voir l’automatisation</a></main></body></html>';
}
for (const route of citedWebsiteRoutes) {
  test(route, () => {
    const html = document(route);
    const result = applyCitedWebsiteQuotes(html, route);
    assert.equal(applyCitedWebsiteQuotes(result, route), result);
    assert.ok(result.includes('component-url="' + websiteNavigationAssetPath + '"'));
    assert.ok(result.includes('<a href="' + websiteQuote + '">Devis gratuit'));
    assert.ok(result.includes('<style data-cited-quote-menu>'));
    assert.ok(result.includes('<a href="/demarrer/?service=automation">Voir l’automatisation</a>'));
    for (const [i,tier] of websiteTiers.entries()) {
      assert.ok(result.includes('href="' + websiteTierQuote(tier).replace('&','&amp;') + '"><strong>' + labels[i] + '</strong></a>'));
      assert.ok(result.includes('"url":"https://flex-web.fr' + websiteTierQuote(tier) + '"'));
    }
    assert.ok(result.includes('<strong>49 € TTC/mois en option</strong>'));
    assert.throws(() => applyCitedWebsiteQuotes(html.replace(labels[0],'Autre montant'), route), /Expected original price/);
    assert.throws(() => applyCitedWebsiteQuotes(html.replace('https://flex-web.fr' + route, 'https://example.org/'), route), /Wrong local page/);
  });
}
test('An unrelated page or bundle remains protected', () => {
  assert.equal(applyCitedWebsiteQuotes('example','/'), 'example');
  assert.throws(() => prepareWebsiteNavigationAsset(Buffer.from('example')), /bundle has changed/);
});
