import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseSitemap} from '../catalogue/inventory.mjs';
import {parallel, rawFile} from '../catalogue/netlify.mjs';
import {edgeFolder, readSite} from '../redesign/contact/delta.mjs';
import {prepareStaticDelta} from '../redesign/contact/prepare-static-delta.mjs';
import {sha, site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {buildCommuneSitemapDelta} from './commune-sitemaps.mjs';
import reviewed from './commune-sitemaps-reviewed.json' with {type:'json'};

export const receiptFile = new URL('./commune-sitemaps-netlify-preview.json', import.meta.url);
export const titlePrefix = 'Variantes FR et EN des communes — ';
const index = '/sitemap.xml';
const origin = 'https://flex-web.fr';
const childFamily = /^\/sitemaps\/(?:fiches-(?:sites|automatisation|applications|crm)|english-(?:websites|ai-automation|applications|crm))-[1-9]\d*\.xml$/;

function withoutLanguageTags(xml) {
  return xml.replace(' xmlns:xhtml="http://www.w3.org/1999/xhtml"', '')
    .replaceAll(/<xhtml:link rel="alternate" hreflang="(?:fr|en)" href="https:\/\/flex-web\.fr\/[a-z0-9/-]+"\/>/g, '');
}

function checkReviewed(changes) {
  for (const [path, {from, to}] of Object.entries(changes)) {
    assert.match(path, childFamily);
    assert.match(from, /^[a-f0-9]{40}$/);
    assert.match(to, /^[a-f0-9]{40}$/);
    assert.notEqual(from, to, path);
  }
  assert.deepEqual(changes, reviewed.changes, 'Paths or hashes differ from the reviewed XML archive');
}

export function applyCommuneDelta(source, receipt) {
  assert.equal(receipt.site, site);
  assert.match(receipt.base, /^[a-f0-9]{24}$/);
  assert.match(receipt.edge, /^[a-f0-9]{64}$/);
  assert.ok(source[edgeFolder + 'manifest.json'] && source[edgeFolder + receipt.edge + '.eszip']);
  assert.equal(digestOf(source), receipt.before);
  checkReviewed(receipt.changes);
  const files = {...source};
  for (const [path, {from, to}] of Object.entries(receipt.changes)) {
    assert.equal(source[path], from, path);
    files[path] = to;
  }
  assert.equal(digestOf(files), receipt.after);
  return files;
}

export async function readCommuneDelta(read) {
  const indexBytes = await read(index);
  const paths = parseSitemap(indexBytes.toString('utf8'), true).map(entry => new URL(entry.loc).pathname);
  assert.equal(new Set(paths).size, paths.length, 'Duplicate child in the sitemap index');
  const documents = new Map();
  await parallel(paths, 6, async path => {
    const bytes = await read(path);
    const xml = bytes.toString('utf8');
    assert.ok(Buffer.from(xml).equals(bytes), 'Unexpected encoding: ' + path);
    documents.set(path, xml);
  });
  const {changes, pairs, counts} = buildCommuneSitemapDelta(documents);
  assert.equal(pairs, reviewed.pairs);
  assert.deepEqual(counts, reviewed.counts);
  const blobs = new Map();
  const hashes = {};
  for (const [path, updated] of changes) {
    assert.match(path, childFamily);
    const original = documents.get(path);
    const before = withoutLanguageTags(original);
    const after = withoutLanguageTags(updated);
    // The archive serializer terminates XML with LF. Preserve all other non-link bytes.
    assert.ok(after === before || (!before.endsWith('\n') && after === before + '\n'), 'Unexpected XML edit: ' + path);
    const bytes = Buffer.from(updated);
    hashes[path] = {from:sha(Buffer.from(original)), to:sha(bytes)};
    blobs.set(path, bytes);
  }
  checkReviewed(hashes);
  return {blobs, hashes, paths:[index, ...paths]};
}

export async function checkCommuneSitemaps(host, files, receipt) {
  assert.match(receipt.preview, /^[a-f0-9]{24}$/);
  assert.ok(host === origin || host === 'https://' + receipt.preview + '--flex-webb.netlify.app');
  if (host === origin) assert.equal((await readSite()).published_deploy.title, titlePrefix + receipt.after);
  const {hashes, paths} = await readCommuneDelta(path => rawFile(receipt.base, path));
  assert.deepEqual(hashes, receipt.changes);
  await parallel(paths, 6, async path => {
    const response = await fetch(host + path, {redirect:'error', signal:AbortSignal.timeout(30000)});
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type') ?? '', /^(?:application|text)\/xml\b/i, path);
    assert.equal(sha(Buffer.from(await response.arrayBuffer())), files[path], 'Unexpected served XML: ' + path);
  });
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [mode, baseId] = process.argv.slice(2);
  assert.ok(['--prepare', '--dry-run'].includes(mode));
  await prepareStaticDelta({baseId, dryRun:mode === '--dry-run', receiptFile, titlePrefix,
    compose:async read => (await readCommuneDelta(read)).blobs,
    applyDelta:applyCommuneDelta, checkPages:checkCommuneSitemaps});
}
