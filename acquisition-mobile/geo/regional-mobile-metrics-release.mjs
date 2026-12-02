import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {prepareStaticDelta} from '../redesign/contact/prepare-static-delta.mjs';
import {edgeFolder, readSite} from '../redesign/contact/delta.mjs';
import {rawFile} from '../catalogue/netlify.mjs';
import {filePath, sha, site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {pageFingerprint} from '../../scripts/seo/indexnow-submit.mjs';
import {regionalMobileRoutes} from './regional-mobile-offers.mjs';
import {ensureRegionalMetrics, metricAssets} from './regional-mobile-metrics.mjs';

export const titlePrefix = 'Mesure des clics devis sur les applications mobiles régionales — ';
export const receiptFile = new URL('./regional-mobile-metrics-preview.json', import.meta.url);
const origin = 'https://flex-web.fr';

async function compose(read) {
  const blobs = new Map();
  for (const route of regionalMobileRoutes) {
    const path = filePath(route);
    const original = await read(path);
    const html = original.toString('utf8');
    assert.ok(original.equals(Buffer.from(html)), path);
    const candidate = ensureRegionalMetrics(html, route);
    assert.notEqual(candidate, html, 'Already updated: ' + route);
    assert.equal(ensureRegionalMetrics(candidate, route), candidate, route);
    assert.equal(pageFingerprint(candidate, origin + route), pageFingerprint(html, origin + route), route);
    blobs.set(path, Buffer.from(candidate));
  }
  return blobs;
}

export function applyMetricsDelta(source, receipt) {
  assert.equal(receipt.site, site);
  assert.match(receipt.edge, /^[a-f0-9]{64}$/);
  assert.ok(source[edgeFolder + 'manifest.json'] && source[edgeFolder + receipt.edge + '.eszip']);
  assert.equal(digestOf(source), receipt.before);
  for (const [asset, hash] of Object.entries(metricAssets)) assert.equal(source[asset.toLowerCase()], hash, asset);
  assert.deepEqual(Object.keys(receipt.changes).sort(), regionalMobileRoutes.map(filePath).sort());
  const files = {...source};
  for (const [path, {from, to}] of Object.entries(receipt.changes)) {
    assert.match(from, /^[a-f0-9]{40}$/);
    assert.equal(source[path], from, path);
    assert.match(to, /^[a-f0-9]{40}$/);
    assert.notEqual(from, to, path);
    files[path] = to;
  }
  assert.equal(digestOf(files), receipt.after);
  return files;
}

export async function checkMetricsPages(host, files, receipt) {
  assert.ok([origin, 'https://' + receipt.preview + '--flex-webb.netlify.app'].includes(host));
  const deploy = host === origin ? (await readSite()).published_deploy : {id:receipt.preview};
  if (host === origin) assert.equal(deploy.title, titlePrefix + receipt.after);
  const bytes = await compose(path => rawFile(receipt.base, path));
  for (const [asset, hash] of Object.entries(metricAssets)) {
    const response = await fetch(host + asset, {redirect:'error', signal:AbortSignal.timeout(30000)});
    assert.equal(response.status, 200, asset);
    assert.equal(sha(Buffer.from(await response.arrayBuffer())), hash, asset);
  }
  for (const route of regionalMobileRoutes) {
    const path = filePath(route);
    const expected = bytes.get(path);
    assert.equal(sha(expected), files[path], path);
    assert.ok(expected.equals(await rawFile(deploy.id, path)), path);
    const response = await fetch(host + route, {redirect:'error', signal:AbortSignal.timeout(30000)});
    assert.equal(response.status, 200, route);
    const html = await response.text();
    assert.equal(ensureRegionalMetrics(html, route), html, route);
    pageFingerprint(html, origin + route, host === origin ? response.headers.get('x-robots-tag') || '' : '');
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  assert.ok(process.argv.length === 4 && ['--prepare', '--dry-run'].includes(process.argv[2]));
  await prepareStaticDelta({baseId:process.argv[3], dryRun:process.argv[2] === '--dry-run',
    compose, applyDelta:applyMetricsDelta, checkPages:checkMetricsPages, receiptFile, titlePrefix});
}
