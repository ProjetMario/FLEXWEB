import test from 'node:test';
import assert from 'node:assert/strict';
import {edgeFolder} from '../redesign/contact/delta.mjs';
import {filePath, sha, site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {applyDelta, verifyQuoteBlock, updateReadingDictionary} from './quote-discovery-release.mjs';

const web = '/creation-site-internet/';
const mobile = '/creation-application-mobile/';

test('a contact link elsewhere on the page cannot satisfy the new quote section check', () => {
  const section = '<section id="preparer-devis-site"><a href="/demarrer/?service=site">Devis site</a></section>';
  verifyQuoteBlock(section, web);
  assert.throws(() => verifyQuoteBlock(section + section, web));
  assert.throws(() => verifyQuoteBlock('<section id="preparer-devis-site"></section><a href="/demarrer/?service=site">Devis</a>', web));
  assert.throws(() => verifyQuoteBlock(section.replace('preparer-devis-site', 'preparer-devis-mobile'), mobile));
});

test('accepts only both offer pages and actually modified sitemaps', () => {
  const edge = 'c'.repeat(64);
  const routes = [filePath(web), filePath(mobile)];
  const shard = '/sitemaps/principal-1.xml';
  const index = '/sitemap.xml';
  const inventory = [...routes, shard, index, '/index.html', edgeFolder + 'manifest.json', edgeFolder + edge + '.eszip'];
  const source = Object.fromEntries(inventory.map(path => [path, sha(path)]));
  function run(paths) {
    const changes = Object.fromEntries(paths.map(path => [path, {from:source[path], to:sha('new ' + path)}]));
    const candidate = {...source, ...Object.fromEntries(paths.map(path => [path, changes[path].to]))};
    return applyDelta(source, {site, edge, changes, before:digestOf(source), after:digestOf(candidate)});
  }
  for (const changedXML of [[], [shard], [shard, index]]) {
    const output = run([...routes, ...changedXML]);
    assert.equal(output['/index.html'], source['/index.html']);
    assert.notEqual(output[routes[1]], source[routes[1]]);
  }
  assert.throws(() => run([...routes, index]));
  assert.throws(() => run([...routes, '/index.html']));
  assert.throws(() => run([routes[0], shard]));
});

test('keeps existing dictionary entries, adds reviewed translations and rejects conflicting entries', () => {
  const original = '{"English":"Anglais","Autre":"Other"}';
  const next = updateReadingDictionary(original, {'Autre':'Other', 'Demander un devis':'Request a quote'});
  assert.deepEqual(JSON.parse(next), {'English':'Anglais','Autre':'Other','Demander un devis':'Request a quote'});
  assert.equal(updateReadingDictionary(next, {'Demander un devis':'Request a quote'}), next);
  assert.throws(() => updateReadingDictionary(original, {'Autre':'Override'}));
});
