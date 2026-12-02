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
  for (const [path, pair] of pairs) {
    if (path === pair.fr) counts[path.split('/')[2]]++;
  }
  const changes = new Map();
  for (const [file, entries] of shards) {
    if (addCommuneAlternates(entries, pairs)) {
      const xml = serializeSitemap(entries);
      assert.deepEqual(parseSitemap(xml), entries, 'Sitemap metadata changed: ' + file);
      changes.set(file, xml);
    }
  }
  return {changes, pairs: pairs.size / 2, counts};
}
