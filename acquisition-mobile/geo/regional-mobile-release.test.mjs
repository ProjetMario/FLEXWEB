import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {regionalMobileRoutes, regionalMobileCopy} from './regional-mobile-offers.mjs';
import {applyRegionalMobileDelta} from './regional-mobile-release.mjs';
import {applyRegionalDictionary, regionalDictionaryPath} from './regional-mobile-reading.mjs';
import {regionalNavigationAssetPath, regionalNavigationSourcePath} from './regional-mobile-navigation.mjs';
import {filePath, sha, site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {edgeFolder} from '../redesign/contact/delta.mjs';
import {makeDictionary} from '../../public/language-assets/dictionary.mjs';

test('a later build preserves all reviewed local translations and other page-specific terms', async () => {
  for (const route of regionalMobileRoutes) {
    const file = new URL('../../public' + regionalDictionaryPath(route), import.meta.url);
    const updated = await readFile(file, 'utf8');
    assert.equal(applyRegionalDictionary(updated, route), updated);
    const english = makeDictionary(JSON.parse(updated));
    const fr = regionalMobileCopy(route), en = regionalMobileCopy(route, 'en');
    for (const field of ['heading','audience','terms','priceAnswer','coverageAnswer','cta']) {
      assert.equal(english(fr[field]), en[field], route + ' ' + field);
    }
    assert.equal(JSON.parse(applyRegionalDictionary('{"Commune":"Municipality"}', route)).Commune, 'Municipality');
  }
});

test('the mobile release rejects changes to an unreviewed route, the original navigation or the active deployment', () => {
  const edge = 'e'.repeat(64);
  const paths = [...regionalMobileRoutes.map(filePath), ...regionalMobileRoutes.map(regionalDictionaryPath), '/sitemaps/principal-1.xml'];
  const source = Object.fromEntries([...paths, regionalNavigationSourcePath, '/', edgeFolder + 'manifest.json', edgeFolder + edge + '.eszip'].map(p => [p, sha(Buffer.from(p))]));
  const update = p => sha(Buffer.from('updated ' + p));
  const changes = Object.fromEntries(paths.map(p => [p, {from:source[p], to:update(p)}]));
  changes[regionalNavigationAssetPath] = {to:update(regionalNavigationAssetPath)};
  const output = {...source, ...Object.fromEntries(Object.entries(changes).map(([p,c]) => [p,c.to]))};
  const receipt = {site, edge, before:digestOf(source), after:digestOf(output), changes};
  assert.deepEqual(applyRegionalMobileDelta(source,receipt), output);
  for (const path of ['/', '/en/contact/index.html', regionalNavigationSourcePath]) {
    const extra = {...changes, [path]:{from:source[path],to:update(path)}};
    assert.throws(() => applyRegionalMobileDelta(source, {...receipt,changes:extra}));
  }
  assert.throws(() => applyRegionalMobileDelta({...source, '/new.html':source['/']}, receipt));
  const incomplete = {...changes};
  delete incomplete[paths[0]];
  assert.throws(() => applyRegionalMobileDelta(source, {...receipt,changes:incomplete}));
});
