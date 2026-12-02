import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {prepareStaticDelta} from '../redesign/contact/prepare-static-delta.mjs';
import {edgeFolder, readSite} from '../redesign/contact/delta.mjs';
import {rawFile} from '../catalogue/netlify.mjs';
import {filePath, sha, site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {pageFingerprint} from '../../scripts/seo/indexnow-submit.mjs';
import {websiteQuoteRevision} from '../src/data/cited-website-quotes.mjs';
import {updatePageSitemaps} from '../assistant-offre/sitemap.mjs';
import {
  applyCitedWebsiteQuotes, citedWebsiteRoutes, prepareWebsiteNavigationAsset,
  websiteNavigationAssetPath, websiteNavigationSourcePath,
} from './cited-website-quotes.mjs';

export const titlePrefix = 'Devis de site à Vevey et Domancy — ';
export const receiptFile = new URL('./cited-website-preview.json', import.meta.url);
const origin = 'https://flex-web.fr';
const indexPath = '/sitemap.xml';
const childPath = '/sitemaps/territoires-1.xml';
const requiredPaths = [...citedWebsiteRoutes.map(filePath), childPath, websiteNavigationAssetPath];

export async function compose(read) {
  const navigation = prepareWebsiteNavigationAsset(await read(websiteNavigationSourcePath));
  assert.equal(navigation.path, websiteNavigationAssetPath);
  const blobs = new Map([[navigation.path, navigation.bytes]]);
  const initialIndex = (await read(indexPath)).toString();
  let indexXML = initialIndex;
  let childXML = (await read(childPath)).toString();
  for (const route of citedWebsiteRoutes) {
    const path = filePath(route);
    const original = (await read(path)).toString();
    const html = applyCitedWebsiteQuotes(original, route);
    assert.notEqual(pageFingerprint(html, origin + route), pageFingerprint(original, origin + route), route);
    assert.equal(applyCitedWebsiteQuotes(html, route), html, route);
    blobs.set(path, Buffer.from(html));
    ({indexXML, childXML} = updatePageSitemaps({route, childPath, date:websiteQuoteRevision, indexXML, childXML}));
  }
  blobs.set(childPath, Buffer.from(childXML));
  if (indexXML !== initialIndex) blobs.set(indexPath, Buffer.from(indexXML));
  return blobs;
}

export function applyDelta(source, receipt) {
  assert.equal(receipt.site, site);
  assert.equal(digestOf(source), receipt.before);
  assert.match(receipt.edge, /^[a-f0-9]{64}$/);
  assert.ok(source[edgeFolder + 'manifest.json'] && source[edgeFolder + receipt.edge + '.eszip']);
  assert.deepEqual(Object.keys(receipt.changes).filter(path => path !== indexPath).sort(), [...requiredPaths].sort());
  const files = {...source};
  for (const [path, {from, to}] of Object.entries(receipt.changes)) {
    if (path === websiteNavigationAssetPath) assert.equal(source[path], undefined, path);
    else assert.match(from, /^[a-f0-9]{40}$/, path);
    assert.equal(from, source[path], path);
    assert.match(to, /^[a-f0-9]{40}$/, path);
    assert.notEqual(to, from, path);
    files[path] = to;
  }
  assert.equal(digestOf(files), receipt.after);
  return files;
}

export async function checkPages(host, files, receipt) {
  assert.ok([origin, 'https://' + receipt.preview + '--flex-webb.netlify.app'].includes(host));
  const deploy = host === origin ? (await readSite()).published_deploy : {id:receipt.preview};
  if (host === origin) assert.equal(deploy.title, titlePrefix + receipt.after);
  const bytes = await compose(path => rawFile(receipt.base, path));
  assert.deepEqual([...bytes.keys()].sort(), Object.keys(receipt.changes).sort());
  for (const [path, content] of bytes) assert.equal(sha(content), files[path], path);
  for (const path of [websiteNavigationSourcePath, websiteNavigationAssetPath, childPath, indexPath]) {
    const response = await fetch(host + path, {redirect:'error', signal:AbortSignal.timeout(30000)});
    assert.equal(response.status, 200, path);
    assert.equal(sha(Buffer.from(await response.arrayBuffer())), files[path], path);
  }
  for (const route of citedWebsiteRoutes) {
    const path = filePath(route);
    assert.ok(bytes.get(path).equals(await rawFile(deploy.id, path)), path);
    const response = await fetch(host + route, {redirect:'error', signal:AbortSignal.timeout(30000)});
    assert.equal(response.status, 200, route);
    const html = await response.text();
    pageFingerprint(html, origin + route, host === origin ? response.headers.get('x-robots-tag') ?? '' : '');
    assert.equal(applyCitedWebsiteQuotes(html, route), html, route);
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  assert.ok(process.argv.length === 4 && ['--prepare', '--dry-run'].includes(process.argv[2]));
  await prepareStaticDelta({baseId:process.argv[3], dryRun:process.argv[2] === '--dry-run',
    compose, applyDelta, checkPages, receiptFile, titlePrefix});
}
