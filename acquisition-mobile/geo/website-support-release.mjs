import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {websiteSupportDate, websiteSupportRoutes} from '../../src/data/geo/website-support.mjs';
import {applyWebsiteSupport} from './website-support.mjs';
import {updatePageSitemaps} from '../assistant-offre/sitemap.mjs';
import {prepareStaticDelta} from '../redesign/contact/prepare-static-delta.mjs';
import {edgeFolder, readSite} from '../redesign/contact/delta.mjs';
import {rawFile} from '../catalogue/netlify.mjs';
import {filePath, sha, site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';

export const titlePrefix = 'Options mensuelles des sites internet — ';
export const receiptFile = new URL('./website-support-preview.json', import.meta.url);
const origin = 'https://flex-web.fr';
const indexPath = '/sitemap.xml';
const shards = new Map([
  ['/sitemaps/territoires-1.xml', [websiteSupportRoutes[0]]],
  ['/sitemaps/english-1.xml', [websiteSupportRoutes[1], websiteSupportRoutes[3]]],
  ['/sitemaps/principal-1.xml', [websiteSupportRoutes[2]]],
]);
const required = [...websiteSupportRoutes.map(filePath), ...shards.keys()];

export async function compose(read) {
  const blobs = new Map();
  let index = (await read(indexPath)).toString();
  const originalIndex = index;
  for (const [shard, routes] of shards) {
    let child = (await read(shard)).toString();
    for (const route of routes) {
      const path = filePath(route);
      const html = (await read(path)).toString();
      const updated = applyWebsiteSupport(html, route);
      assert.notEqual(updated, html, route);
      assert.equal(applyWebsiteSupport(updated, route), updated, route);
      blobs.set(path, Buffer.from(updated));
      ({childXML:child, indexXML:index} = updatePageSitemaps({
        route, childPath:shard, date:websiteSupportDate, childXML:child, indexXML:index,
      }));
    }
    blobs.set(shard, Buffer.from(child));
  }
  if (index !== originalIndex) blobs.set(indexPath, Buffer.from(index));
  return blobs;
}

export function applyDelta(source, receipt) {
  assert.equal(receipt.site, site);
  assert.match(receipt.edge, /^[a-f0-9]{64}$/);
  assert.ok(source[edgeFolder + 'manifest.json'] && source[edgeFolder + receipt.edge + '.eszip']);
  assert.equal(digestOf(source), receipt.before);
  assert.deepEqual(Object.keys(receipt.changes).filter(path => path !== indexPath).sort(), [...required].sort());
  const files = {...source};
  for (const [path, {from, to}] of Object.entries(receipt.changes)) {
    assert.match(from, /^[a-f0-9]{40}$/);
    assert.equal(source[path], from, path);
    assert.match(to, /^[a-f0-9]{40}$/);
    assert.notEqual(from,to,path);
    files[path] = to;
  }
  assert.equal(digestOf(files),receipt.after);
  return files;
}

export async function checkPages(host, files, receipt) {
  assert.ok([origin, 'https://' + receipt.preview + '--flex-webb.netlify.app'].includes(host));
  const deploy = host === origin ? (await readSite()).published_deploy : {id:receipt.preview};
  if (host === origin) assert.equal(deploy.title,titlePrefix + receipt.after);
  const expected = await compose(path => rawFile(receipt.base, path));
  assert.deepEqual([...expected.keys()].sort(),Object.keys(receipt.changes).sort());
  for (const [path, bytes] of expected) {
    assert.equal(sha(bytes), files[path], path);
    assert.ok(bytes.equals(await rawFile(deploy.id, path)), path);
    const route = path.replace(/\/index\.html$/, '/');
    const response = await fetch(host + route, {redirect:'error', signal:AbortSignal.timeout(30000)});
    assert.equal(response.status, 200, route);
    if (websiteSupportRoutes.includes(route)) {
      const html = await response.text();
      assert.equal(applyWebsiteSupport(html, route),html, route);
    } else assert.equal(sha(Buffer.from(await response.arrayBuffer())), files[path], path);
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  assert.ok(process.argv.length === 4 && ['--prepare', '--dry-run'].includes(process.argv[2]));
  await prepareStaticDelta({baseId:process.argv[3], dryRun:process.argv[2] === '--dry-run',
    compose, applyDelta, checkPages, receiptFile, titlePrefix});
}
