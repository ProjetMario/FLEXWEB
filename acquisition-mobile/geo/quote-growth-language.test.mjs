import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {parseFragment} from 'parse5';
import {makeDictionary} from '../../public/language-assets/dictionary.mjs';
import {quoteEntryRoutes, renderQuoteEntry} from './quote-entry.mjs';
import {applyQuoteGrowthDictionary, quoteGrowthDictionaryPath} from './quote-growth-language.mjs';

const assetRoot = new URL('../../public/language-assets/data/', import.meta.url);
const readJSON = async path => JSON.parse(await readFile(new URL(path, assetRoot)));
const common = await readJSON('fr-en/common.json');
const approved = JSON.parse(await readFile(new URL('../language/reviewed.json', import.meta.url)))['fr-en'];

async function reader(route) {
  const hash = createHash('sha256').update(route).digest('hex');
  const group = (await readJSON('routes/'+hash.slice(0,2)+'.json'))[hash.slice(2,18)][0];
  return makeDictionary({...common, ...await readJSON('fr-en/'+group+'.json')});
}

test('the common deployment delta is additive, idempotent and matches the approved dictionary', () => {
  assert.equal(quoteGrowthDictionaryPath, '/language-assets/data/fr-en/common.json');
  const input = '{"Autre contenu":"Existing translation"}';
  const merged = applyQuoteGrowthDictionary(Buffer.from(input));
  assert.equal(JSON.parse(merged)['Autre contenu'], 'Existing translation');
  assert.equal(applyQuoteGrowthDictionary(merged), merged);
  for (const [fr, en] of Object.entries(JSON.parse(applyQuoteGrowthDictionary('{}')))) {
    assert.equal(common[fr], en, fr);
    assert.equal(approved[fr], en, fr);
  }
});

test('all three quote entries and their price have an English reading on their own routes', async () => {
  function texts(node) {
    return node.nodeName === '#text' ? [node.value.trim()].filter(Boolean) : (node.childNodes ?? []).flatMap(texts);
  }
  for (const route of quoteEntryRoutes) {
    const translate = await reader(route);
    const labels = texts(parseFragment(renderQuoteEntry(route))).map(translate);
    assert.ok(labels.includes('Request a quote for my website'), route);
    if (!route.includes('pas-cher')) {
      assert.ok(labels.includes('Essential brochure website · €299 incl. VAT'), route);
      assert.ok(labels.includes('as a one-off payment.'), route);
      assert.ok(labels.includes('See the services and optional extras'), route);
      assert.ok(labels.includes('Call +33 7 57 83 02 62'), route);
    }
  }
});

test('the French pricing FAQ reads each website price, its floor and the optional monthly costs in English', async () => {
  const translate = await reader('/creation-site-internet-vevey/');
  assert.equal(translate('Premium à partir de 990 € TTC'), 'Premium from €990 incl. VAT');
  const faq = Object.keys(common).find(k => k.startsWith('Trois formules sont proposées pour la création du site : Essentielle'));
  assert.ok(faq);
  const answer = translate(faq);
  for (const expected of ['Essential €299 incl. VAT', 'Business €590 incl. VAT', 'Premium from €990 incl. VAT', '€49 incl. VAT per month', '€99 incl. VAT per month']) assert.ok(answer.includes(expected), expected);
});
