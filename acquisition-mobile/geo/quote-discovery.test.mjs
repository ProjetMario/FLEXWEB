import test from 'node:test';
import assert from 'node:assert/strict';
import {parse} from 'parse5';
import {applyQuoteDiscovery, quoteDiscoveryRoutes} from './quote-discovery.mjs';

for (const route of quoteDiscoveryRoutes) {
  test('updates only the intended offer and preserves its quote and pricing data for ' + route, () => {
    const url = 'https://flex-web.fr' + route;
    const mobile = route.includes('mobile');
    const section = mobile ? 'preparer-devis-mobile' : 'preparer-devis-site';
    const oldPrice = {'@type':'Offer', price:mobile ? 1990 : 299, priceCurrency:'EUR', url};
    const provider = {'@id':'https://flex-web.fr/#organization'};
    const graph = {'@graph':[
      {'@type':'WebPage', url, name:'Ancien titre'},
      {'@type':'Service', url, provider, offers:[oldPrice]},
      {'@type':'FAQPage', mainEntity:[{name:'Une question existante'}]},
    ]};
    const qa = '<section id="faq"><h2>Questions</h2></section>';
    const measurement = '<script src="/mesure.js"></script>';
    const metadata = ['description','og:title','og:description','twitter:title','twitter:description'].map(name =>
      '<meta name="' + name + '" content="ancien texte">').join('');
    const original = '<!doctype html><html lang="fr"><head><title>Ancien titre</title>' + metadata +
      '<link rel="canonical" href="' + url + '"><script type="application/ld+json">' + JSON.stringify(graph) +
      '</script></head><body><main><h1>Offre</h1>' + qa +
      '<p class="offer-note"><time datetime="2026-12-02">2 décembre 2026</time></p></main>' + measurement + '</body></html>';
    const html = applyQuoteDiscovery(original, route);
    assert.equal(applyQuoteDiscovery(html, route), html);
    assert.throws(() => applyQuoteDiscovery(original.replace(url, 'https://example.com/'), route));
    assert.ok(html.indexOf('id="' + section + '"') < html.indexOf(qa));
    assert.ok(html.includes(measurement));
    const document = parse(html);
    const head = document.childNodes.find(node => node.tagName === 'html').childNodes[0];
    const updated = JSON.parse(head.childNodes.find(node => node.tagName === 'script').childNodes[0].value)['@graph'];
    assert.equal(updated[0].name, head.childNodes.find(node => node.tagName === 'title').childNodes[0].value);
    assert.deepEqual(updated[1].offers, [oldPrice]);
    assert.deepEqual(updated[1].provider, provider);
    assert.deepEqual(updated[2], graph['@graph'][2]);
    assert.ok(html.includes(mobile ? '3 décembre 2026' : '2 décembre 2026'));
  });
}
