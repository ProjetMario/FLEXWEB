import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {androidProofDate, androidProofFor, androidProofRoutes} from '../src/data/android-proof.mjs';
import {applyAndroidProof} from './android-proof.mjs';
import {addAndroidSummary, androidSummaryPaths} from './android-proof-resources.mjs';
import {updatePageSitemaps} from '../assistant-offre/sitemap.mjs';
import {prepareStaticDelta} from '../redesign/contact/prepare-static-delta.mjs';
import {edgeFolder, readSite} from '../redesign/contact/delta.mjs';
import {rawFile} from '../catalogue/netlify.mjs';
import {filePath, sha, site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {pageFingerprint} from '../../scripts/seo/indexnow-submit.mjs';

export const titlePrefix = 'FootNation sur Google Play — ';
export const receiptFile = new URL('./android-proof-preview.json', import.meta.url);
const origin = 'https://flex-web.fr';
const indexPath = '/sitemap.xml';
const shards = ['/sitemaps/principal-1.xml','/sitemaps/english-1.xml'];
const dictionaries = [
  '/language-assets/data/fr-en/page-11dc5432fd85edec.json',
  '/language-assets/data/fr-en/page-3b07fe9bfcebd693.json',
];
const required = [...androidProofRoutes.map(filePath), ...androidSummaryPaths, ...shards, ...dictionaries];

async function compose(read) {
  const blobs = new Map();
  let index = (await read(indexPath)).toString();
  const originalIndex = index;
  for (const [i, shard] of shards.entries()) {
    let child = (await read(shard)).toString();
    for (const route of androidProofRoutes.filter(path => path.startsWith('/en/') === (i === 1))) {
      const path = filePath(route);
      const html = (await read(path)).toString('utf8');
      const updated = applyAndroidProof(html, route);
      assert.notEqual(pageFingerprint(html, origin + route), pageFingerprint(updated, origin + route), route);
      assert.equal(applyAndroidProof(updated, route), updated, route);
      blobs.set(path, Buffer.from(updated));
      ({childXML:child, indexXML:index} = updatePageSitemaps({
        route, childPath:shard, date:androidProofDate, childXML:child, indexXML:index,
      }));
    }
    blobs.set(shard, Buffer.from(child));
  }
  if (index !== originalIndex) blobs.set(indexPath, Buffer.from(index));
  for (const path of androidSummaryPaths) {
    const current = (await read(path)).toString();
    const updated = addAndroidSummary(current);
    assert.notEqual(current, updated, path);
    assert.equal(addAndroidSummary(updated), updated, path);
    blobs.set(path, Buffer.from(updated));
  }
  const fr = androidProofFor('/applications/android/');
  for (const path of dictionaries) {
    const existing = JSON.parse((await read(path)).toString());
    const reviewed = JSON.parse(await readFile(new URL('../../public' + path, import.meta.url), 'utf8'));
    for (const key of [fr.text, fr.label, '2 décembre 2026']) {
      assert.ok(typeof reviewed[key] === 'string' && reviewed[key].length, path + ' ' + key);
      existing[key] = reviewed[key];
    }
    blobs.set(path, Buffer.from(JSON.stringify(existing) + '\n'));
  }
  return blobs;
}

export function applyAndroidProofDelta(source, receipt) {
  assert.equal(receipt.site, site);
  assert.match(receipt.edge, /^[a-f0-9]{64}$/);
  assert.ok(source[edgeFolder + 'manifest.json'] && source[edgeFolder + receipt.edge + '.eszip']);
  assert.equal(digestOf(source), receipt.before);
  const changes = Object.keys(receipt.changes);
  assert.deepEqual(changes.filter(path => path !== indexPath).sort(), [...required].sort());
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

export async function checkAndroidProofPages(host, files, receipt) {
  assert.ok([origin, 'https://' + receipt.preview + '--flex-webb.netlify.app'].includes(host));
  const deploy = host === origin ? (await readSite()).published_deploy : {id:receipt.preview};
  if (host === origin) assert.equal(deploy.title, titlePrefix + receipt.after);
  const expected = await compose(path => rawFile(receipt.base, path));
  assert.deepEqual([...expected.keys()].sort(), Object.keys(receipt.changes).sort());
  for (const [path, bytes] of expected) {
    assert.equal(sha(bytes), files[path], path);
    assert.ok(bytes.equals(await rawFile(deploy.id, path)), path);
    const route = path.replace(/\/index\.html$/, '/');
    const response = await fetch(host + route, {redirect:'error', signal:AbortSignal.timeout(30000)});
    assert.equal(response.status, 200, route);
    if (androidProofRoutes.includes(route)) {
      const html = await response.text();
      pageFingerprint(html, origin + route, host === origin ? response.headers.get('x-robots-tag') || '' : '');
      assert.equal(applyAndroidProof(html, route), html, route);
    } else {
      assert.equal(sha(Buffer.from(await response.arrayBuffer())), files[path], path);
    }
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  assert.ok(process.argv.length === 4 && ['--prepare', '--dry-run'].includes(process.argv[2]));
  await prepareStaticDelta({baseId:process.argv[3], dryRun:process.argv[2] === '--dry-run',
    compose, applyDelta:applyAndroidProofDelta, checkPages:checkAndroidProofPages, receiptFile, titlePrefix});
}
