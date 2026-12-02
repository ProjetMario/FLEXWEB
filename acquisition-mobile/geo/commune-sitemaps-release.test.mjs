import assert from 'node:assert/strict';
import test from 'node:test';
import {edgeFolder} from '../redesign/contact/delta.mjs';
import {site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {applyCommuneDelta} from './commune-sitemaps-release.mjs';
import reviewed from './commune-sitemaps-reviewed.json' with {type:'json'};

const edge = 'e'.repeat(64);
const from = 'a'.repeat(40);
const to = 'b'.repeat(40);

function unexpectedReceipt(path) {
  const source = {[path]:from, [edgeFolder + 'manifest.json']:from, [edgeFolder + edge + '.eszip']:from};
  const receipt = {site, base:'c'.repeat(24), edge, before:digestOf(source),
    after:digestOf({...source, [path]:to}), changes:{[path]:{from, to}}};
  return () => applyCommuneDelta(source, receipt);
}

test('the commune release excludes the index, the main child and HTML', () => {
  for (const path of ['/sitemap.xml', '/sitemaps/principal-1.xml', '/index.html']) {
    assert.throws(unexpectedReceipt(path), {code:'ERR_ASSERTION'});
  }
});

test('an allowed local child still requires the certified inputs and outputs', () => {
  assert.throws(unexpectedReceipt('/sitemaps/fiches-sites-1.xml'), /reviewed XML archive/);
});

test('applies the reviewed XML files and preserves unrelated changes on a newer production', () => {
  const source = {'/index.html':from, '/sitemap.xml':to, '/sitemaps/principal-1.xml':to,
    [edgeFolder + 'manifest.json']:from, [edgeFolder + edge + '.eszip']:from};
  const result = {...source};
  for (const [path, row] of Object.entries(reviewed.changes)) {
    source[path] = row.from;
    result[path] = row.to;
  }
  const receipt = {site, base:'c'.repeat(24), edge, before:digestOf(source), after:digestOf(result), changes:reviewed.changes};
  assert.deepEqual(applyCommuneDelta(source, receipt), result);
  const changedSource = {...source, [Object.keys(reviewed.changes)[0]]:to};
  assert.throws(() => applyCommuneDelta(changedSource, {...receipt, before:digestOf(changedSource)}));
});
