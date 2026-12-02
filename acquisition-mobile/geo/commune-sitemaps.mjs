import assert from 'node:assert/strict';
import {englishAxes, publishedCommunePairs} from '../../src/lib/seo/english.mjs';
import {origin} from '../../src/lib/seo/xml.mjs';
import {addCommuneAlternates, parseSitemap, serializeSitemap} from '../catalogue/inventory.mjs';

// Inspect the whole active index first: either language may live in another shard.
export function buildCommuneSitemapDelta(documents) {
  const paths = new Set();
  const shards = new Map();
  for (const [file, xml] of documents) {
    const entries = parseSitemap(xml);
    for (const {loc} of entries) {
      const path = loc.slice(origin.length);
      assert.ok(!paths.has(path), 'Duplicate sitemap URL: ' + loc);
      paths.add(path);
    }
    shards.set(file, entries);
  }

  const pairs = publishedCommunePairs(paths);
  const counts = Object.fromEntries(Object.keys(englishAxes).map(axis => [axis, 0]));
  const changes = new Map();
  const actual = new Map();
  for (const [file, entries] of shards) {
    if (addCommuneAlternates(entries, pairs)) {
      const xml = serializeSitemap(entries);
      assert.deepEqual(parseSitemap(xml), entries, 'Sitemap metadata changed: ' + file);
      changes.set(file, xml);
    }
    for (const entry of entries) {
      const path = entry.loc.slice(origin.length);
      if (pairs.has(path)) actual.set(path, entry.alternates);
    }
  }
  assert.deepEqual(actual, pairs, 'Incomplete or asymmetric commune language pairs');
  for (const [path, pair] of actual) {
    if (path === pair.fr) counts[path.split('/')[2]]++;
  }
  return {changes, pairs: actual.size / 2, counts};
}
