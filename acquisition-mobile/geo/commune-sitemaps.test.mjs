import assert from 'node:assert/strict';
import test from 'node:test';
import {parseSitemap} from '../catalogue/inventory.mjs';
import {buildCommuneSitemapDelta} from './commune-sitemaps.mjs';
import {origin, urlset} from '../../src/lib/seo/xml.mjs';
import {publishedCommunePairs} from '../../src/lib/seo/english.mjs';

const fr = '/territoires/sites/saint-pierre-97416/';
const en = '/en/locations/websites/saint-pierre-97416/';
const unmatched = '/territoires/automatisation/saint-pierre-97416/';
const directory = '/en/locations/websites/';
const unrelated = '/france/sites/saint-pierre-97416/';
const frFile = '/sitemaps/fiches-sites-1.xml';
const enFile = '/sitemaps/english-websites-1.xml';

test('only published counterparts for the same commune and service are annotated', () => {
  // Uvea occurs in the restored catalogue as a historical district.
  const paths = new Set([fr, en, unmatched, directory, unrelated,
    '/territoires/sites/uvea-98613/', '/en/locations/websites/uvea-98613/']);
  const pairs = publishedCommunePairs(paths);
  assert.deepEqual([...pairs.keys()].sort(), [fr, en].sort());
  for (const path of [fr, en]) {
    const [entry] = parseSitemap(urlset([{url:path, alternates:pairs.get(path)}]));
    assert.deepEqual(entry, {loc:origin + path, alternates:{fr, en}});
  }
  assert.ok(!urlset([{url:unmatched}]).includes('xmlns:xhtml'));
});

test('preserves sitemap metadata and order, including across shards, on repeat runs', () => {
  const dated = urlset([{url:fr, lastmod:'2026-11-05'}, {url:unmatched}])
    .replace('</lastmod>', '</lastmod><priority>0.6</priority>');
  const otherFile = '/sitemaps/principal-1.xml';
  const docs = new Map([[frFile, dated], [enFile, urlset([{url:directory}, {url:en}])],
    [otherFile, urlset([{url:unrelated}])]]);
  const {changes, pairs, counts} = buildCommuneSitemapDelta(docs);
  assert.deepEqual([...changes.keys()], [frFile, enFile]);
  assert.equal(pairs, 1);
  assert.deepEqual(counts, {sites:1, automatisation:0, applications:0, crm:0});
  const [first, second] = parseSitemap(changes.get(frFile));
  assert.deepEqual(first, {loc:origin+fr, lastmod:'2026-11-05', priority:'0.6', alternates:{fr,en}});
  assert.deepEqual(second, {loc:origin+unmatched});
  assert.deepEqual(parseSitemap(changes.get(enFile)), [{loc:origin+directory}, {loc:origin+en, alternates:{fr,en}}]);
  assert.equal(buildCommuneSitemapDelta(new Map([...docs, ...changes])).changes.size, 0);
  assert.throws(() => buildCommuneSitemapDelta(new Map([...docs, ['/sitemaps/copy-1.xml', dated]])), /Duplicate sitemap URL/);
});

test('rejects stale annotations when a counterpart is absent or the area is not a commune', () => {
  const missing = urlset([{url:fr, alternates:{fr, en}}]);
  assert.throws(() => buildCommuneSitemapDelta(new Map([[frFile, missing]])), /Unmatched commune/);
  const district = {fr:'/territoires/sites/uvea-98613/', en:'/en/locations/websites/uvea-98613/'};
  const docs = new Map(Object.entries(district).map(([lang, url]) =>
    [lang === 'fr' ? frFile : enFile, urlset([{url, alternates:district}])]));
  assert.throws(() => buildCommuneSitemapDelta(docs), /Unmatched commune/);
});
