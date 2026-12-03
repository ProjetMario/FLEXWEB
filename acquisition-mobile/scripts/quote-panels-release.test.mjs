import assert from 'node:assert/strict';
import {test} from 'node:test';
import {quoteDictionaryPath, quotePanelDictionary, quotePanelRoutes} from '../language/quote-panel-reading.mjs';
import {quoteOfferTranslations} from '../src/components/quote-offers.mjs';
import {edgeFolder} from '../redesign/contact/delta.mjs';
import {filePath, site} from './baseline.mjs';
import {digestOf} from './deploys.mjs';
import {applyDelta} from './quote-panels-release.mjs';

const indices = [
  ['30', 'b17f71757326f685', 'page-30b17f71757326f6'],
  ['81', '65419bdf39dade5b', 'page-8165419bdf39dade'],
];
test('la lecture anglaise conserve le vocabulaire du formulaire et traduit tous les tarifs', async () => {
  for (const [i, route] of quotePanelRoutes.entries()) {
    const [shard, key, group] = indices[i];
    const entries = {
      [`/language-assets/data/routes/${shard}.json`]: {[key]:[group, null, null]},
      [`/language-assets/data/fr-en/${group}.json`]: {'Téléphone':'Phone'},
    };
    const read = path => Buffer.from(JSON.stringify(entries[path]));
    const [path, bytes] = await quotePanelDictionary(route, read);
    assert.equal(path, quoteDictionaryPath(route));
    const result = JSON.parse(bytes);
    assert.equal(result['Téléphone'], 'Phone');
    for (const [fr, en] of Object.entries(quoteOfferTranslations)) assert.equal(result[fr], en);
    assert.equal(result['Essentielle — 299 € TTC'], 'Essential — €299 incl. VAT');
    assert.equal(result['Premium — Au-delà de 9 990 € TTC'], 'Premium — Above €9,990 incl. VAT');
    entries[path] = JSON.parse(bytes);
    assert.ok((await quotePanelDictionary(route, read))[1].equals(bytes));
  }
});

const beforeHash = '1'.repeat(40), afterHash = '2'.repeat(40);
function fixture(extra = {}) {
  const base = '1'.repeat(24), edge = 'e'.repeat(64);
  const existing = quotePanelRoutes.flatMap(r => [filePath(r), quoteDictionaryPath(r)]);
  const source = Object.fromEntries([...existing, '/index.html', '/sitemap.xml', edgeFolder + 'manifest.json', edgeFolder + edge + '.eszip'].map(p => [p, beforeHash]));
  const changes = Object.fromEntries(existing.map(p => [p, {from:beforeHash, to:afterHash}]));
  const hash = 'a'.repeat(16);
  for (const [name, ext] of [['startproject','js'], ['startapplication','js'], ['quoteoffers','js'], ['quoteoffers','css']]) {
    changes[`/_astro/${name}.${hash}.${ext}`] = {to:afterHash};
  }
  Object.assign(changes, extra);
  const files = {...source, ...Object.fromEntries(Object.entries(changes).map(([p,c]) => [p,c.to]))};
  const receipt = {site, base, edge, before:digestOf(source), after:digestOf(files), changes};
  return {source, files, receipt};
}

test('la publication réutilise tous les fichiers étrangers aux deux formulaires', () => {
  const {source, files, receipt} = fixture();
  assert.deepEqual(applyDelta(source, JSON.parse(JSON.stringify(receipt))), files);
  for (const path of ['/sitemap.xml', '/index.html', '/language-assets/reader.mjs']) {
    const bad = fixture({[path]:{from:beforeHash, to:afterHash}});
    assert.throws(() => applyDelta(bad.source, bad.receipt), /Unrelated asset/);
  }
});
