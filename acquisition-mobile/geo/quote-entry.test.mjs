import assert from 'node:assert/strict';
import {test} from 'node:test';
import {parse} from 'parse5';
import {applyQuoteEntry, quoteEntryRoutes} from './quote-entry.mjs';
import publicContact from '../redesign/contact/edge/public-contact.js';

const [budget, ...cities] = quoteEntryRoutes;
const quote = '/demarrer/?service=site';
const phone = 'tel:+33757830262';
const attr = (node, name) => node.attrs?.find(a => a.name === name)?.value;
function elements(node, tag) {
  return [...(node.tagName === tag ? [node] : []), ...(node.childNodes ?? []).flatMap(c => elements(c, tag))];
}
const links = node => elements(node, 'a').map(n => attr(n, 'href'));
function page(route, body) {
  return '<!doctype html><html lang="fr"><head><link rel="canonical" href="https://flex-web.fr' + route +
    '"><link rel="stylesheet" href="/_astro/global.Q1lBFseD.css"></head><body><main>' + body + '</main></body></html>';
}

test('the budget page adds a site quote and retains its contact and phone actions through the edge', async () => {
  const source = page(budget, `<article><header><h1>Site vitrine à 299 € TTC</h1><p>Jusqu’à cinq pages.</p>
    <a class="action" href="mailto:contact@flex-web.fr">Décrire mon projet</a>
    <p><a href="${phone}">Téléphone</a></p></header></article>`);
  const result = applyQuoteEntry(source, budget);
  assert.equal(applyQuoteEntry(result, budget), result);
  const response = await publicContact(new Request('https://flex-web.fr' + budget), {
    next: () => new Response(result, {headers:{'content-type':'text/html'}}),
  });
  const doc = parse(await response.text());
  const header = elements(doc, 'header')[0];
  assert.deepEqual(links(header), [quote, '/contact/', phone]);
  const actions = elements(header, 'a').filter(n => attr(n, 'class') === 'action');
  assert.equal(actions.length, 1);
  assert.equal(attr(actions[0], 'data-conversion-event'), 'quote_click');
  assert.equal(attr(actions[0], 'data-conversion-service'), 'site');
});

for (const city of cities) {
  test('the city introduction links to scope, site quote and telephone on ' + city, () => {
    const original = page(city, `<div><h1>Création de site internet</h1><p>Présentation.</p>
      <p>La ville.</p><section><h2>En bref</h2><p>Le service.</p></section>
      <a href="${quote}">Demander un devis</a></div>`);
    const result = applyQuoteEntry(original, city);
    assert.equal(applyQuoteEntry(result, city), result);
    const doc = parse(result);
    const intro = elements(doc, 'div').find(n => attr(n, 'data-flexweb-quote-entry') !== undefined);
    assert.deepEqual(links(intro), ['/pricing/', quote, phone]);
    assert.match(result, /299 € TTC/);
    assert.ok(result.indexOf('data-flexweb-quote-entry') < result.indexOf('La ville.'));
    assert.deepEqual(elements(intro, 'a').map(n => attr(n, 'data-conversion-event')), [undefined,'quote_click','phone_click']);
    assert.deepEqual(links(doc), ['/pricing/',quote,phone,quote]);
    const listeners = elements(doc, 'script').filter(n => attr(n,'src')?.includes('/ConversionEvents.'));
    assert.equal(listeners.length, 1);
    const existing = original.replace('</head>', '<script type="module" src="/_astro/ConversionEvents.other.js"></script></head>');
    assert.equal(elements(parse(applyQuoteEntry(existing, city)), 'script').length, 1);
    const early = original.replace('</h1>', `</h1><p><a href="${quote}">Préparer mon devis</a></p>`);
    assert.equal(applyQuoteEntry(early, city), early);
    assert.throws(() => applyQuoteEntry(original, budget), /canonical|Expected values/);
  });
}
