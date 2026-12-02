import test from 'node:test';
import assert from 'node:assert/strict';
import {androidProofRoutes} from '../src/data/android-proof.mjs';
import {addAndroidSummary, androidSummaryPaths} from './android-proof-resources.mjs';
import {applyAndroidProofDelta} from './android-proof-release.mjs';
import {edgeFolder} from '../redesign/contact/delta.mjs';
import {filePath, sha, site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';

test('preserves the Apple source and other resources while adding the Android listing only once', () => {
  const apple = '- [FootNation sur l’App Store](https://apps.apple.com/fr/app/footnation/id6803557829)';
  const example = '# Flex-Web\n\n' + apple + '\n- [FootNation sur iPhone et iPad](https://flex-web.fr/realisations/footnation/)\n';
  const next = addAndroidSummary(example);
  assert.ok(next.includes(apple));
  assert.ok(next.includes('[FootNation sur iPhone, iPad et Android]'));
  assert.ok(next.includes('play.google.com/store/apps/details?id=com.footnation.app&hl=fr&gl=FR'));
  assert.equal(addAndroidSummary(next), next);
  assert.throws(() => addAndroidSummary(example.replace(apple, '')));
  assert.throws(() => addAndroidSummary(next + next));
});

test('accepts only reviewed content, dictionaries and sitemap updates', () => {
  const keys = [...androidProofRoutes.map(filePath), ...androidSummaryPaths, '/sitemaps/principal-1.xml','/sitemaps/english-1.xml',
    '/language-assets/data/fr-en/page-11dc5432fd85edec.json','/language-assets/data/fr-en/page-3b07fe9bfcebd693.json'];
  const edge = 'c'.repeat(64);
  const base = Object.fromEntries([...keys, '/index.html','/sitemap.xml',edgeFolder + 'manifest.json',edgeFolder + edge + '.eszip'].map(path => [path, sha(path)]));
  const changes = Object.fromEntries(keys.map(path => [path,{from:base[path],to:sha('updated '+path)}]));
  const files = {...base,...Object.fromEntries(keys.map(path=>[path,changes[path].to]))};
  const receipt = {site,edge,before:digestOf(base),after:digestOf(files),changes};
  assert.deepEqual(applyAndroidProofDelta(base, receipt), files);
  assert.throws(() => applyAndroidProofDelta(base,{...receipt,changes:{...changes,'/index.html':{from:base['/index.html'],to:sha('edited')}}}));
  const missing = {...changes};
  delete missing[keys[0]];
  assert.throws(() => applyAndroidProofDelta(base, {...receipt,changes:missing}));
});
