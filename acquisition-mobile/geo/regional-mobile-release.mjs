import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {prepareStaticDelta} from '../redesign/contact/prepare-static-delta.mjs';
import {edgeFolder, readSite} from '../redesign/contact/delta.mjs';
import {updatePageSitemaps} from '../assistant-offre/sitemap.mjs';
import {rawFile} from '../catalogue/netlify.mjs';
import {filePath, sha, site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {pageFingerprint} from '../../scripts/seo/indexnow-submit.mjs';
import {applyRegionalMobileOffers, regionalMobileRoutes} from './regional-mobile-offers.mjs';
import {regionalNavigationSourcePath, regionalNavigationAssetPath, prepareRegionalNavigationAsset, applyRegionalMobileNavigation} from './regional-mobile-navigation.mjs';
import {regionalDictionaryPath, applyRegionalDictionary} from './regional-mobile-reading.mjs';
import {regionalMobileOffersReviewed} from '../../src/data/regional-mobile-locations.mjs';

export const titlePrefix = 'Devis des applications mobiles en Savoie et Haute-Savoie — ';
export const receiptFile = new URL('./regional-mobile-preview.json', import.meta.url);
const origin = 'https://flex-web.fr';
const indexPath = '/sitemap.xml';
const childPath = '/sitemaps/principal-1.xml';
const htmlPaths = regionalMobileRoutes.map(filePath);
const dictionaryPaths = regionalMobileRoutes.map(regionalDictionaryPath);
const required = [...htmlPaths, ...dictionaryPaths, regionalNavigationAssetPath, childPath];

async function compose(read) {
  const navigation = prepareRegionalNavigationAsset(await read(regionalNavigationSourcePath));
  assert.equal(navigation.path, regionalNavigationAssetPath);
  const blobs = new Map([[navigation.path, navigation.bytes]]);
  for (const route of regionalMobileRoutes) {
    const path = filePath(route);
    const original = (await read(path)).toString();
    const update = html => applyRegionalMobileNavigation(applyRegionalMobileOffers(html, route), route, navigation.path);
    const html = update(original);
    assert.notEqual(html, original, path);
    assert.equal(update(html), html, path);
    blobs.set(path, Buffer.from(html));
    const dictionary = regionalDictionaryPath(route);
    blobs.set(dictionary, Buffer.from(applyRegionalDictionary((await read(dictionary)).toString(), route)));
  }
  const previous = {childXML:(await read(childPath)).toString(), indexXML:(await read(indexPath)).toString()};
  let xml = previous;
  for (const route of regionalMobileRoutes) xml = updatePageSitemaps({route, childPath, date:regionalMobileOffersReviewed, ...xml});
  if (xml.childXML !== previous.childXML) blobs.set(childPath, Buffer.from(xml.childXML));
  if (xml.indexXML !== previous.indexXML) blobs.set(indexPath, Buffer.from(xml.indexXML));
  return blobs;
}

export function applyRegionalMobileDelta(source, receipt) {
  assert.equal(receipt.site, site);
  assert.equal(digestOf(source), receipt.before);
  assert.match(receipt.edge, /^[a-f0-9]{64}$/);
  assert.ok(source[edgeFolder + 'manifest.json'] && source[edgeFolder + receipt.edge + '.eszip']);
  const paths = Object.keys(receipt.changes);
  assert.deepEqual(paths.filter(p => p !== indexPath).sort(), [...required].sort());
  const files = {...source};
  for (const [path, {from, to}] of Object.entries(receipt.changes)) {
    if (path === regionalNavigationAssetPath) assert.equal(source[path], undefined, path);
    else assert.match(source[path], /^[a-f0-9]{40}$/, path);
    assert.equal(source[path], from, path);
    assert.match(to, /^[a-f0-9]{40}$/, path);
    assert.notEqual(from, to, path);
    files[path] = to;
  }
  assert.equal(digestOf(files), receipt.after);
  return files;
}

export async function checkRegionalMobilePages(host, files, receipt) {
  assert.ok([origin, 'https://' + receipt.preview + '--flex-webb.netlify.app'].includes(host));
  const deployed = host === origin ? (await readSite()).published_deploy : {id:receipt.preview};
  if (host === origin) assert.equal(deployed.title, titlePrefix + receipt.after);
  const expected = await compose(path => rawFile(receipt.base, path));
  assert.deepEqual([...expected.keys()].sort(), Object.keys(receipt.changes).sort());
  for (const [path, bytes] of expected) assert.equal(sha(bytes), files[path], path);
  for (const path of [indexPath, childPath, ...dictionaryPaths, regionalNavigationAssetPath, regionalNavigationSourcePath]) {
    const res = await fetch(host + path, {redirect:'error', signal:AbortSignal.timeout(30000)});
    assert.equal(res.status, 200, path);
    assert.equal(sha(Buffer.from(await res.arrayBuffer())), files[path], path);
  }
  for (const route of regionalMobileRoutes) {
    const path = filePath(route);
    assert.equal(sha(await rawFile(deployed.id, path)), files[path], path);
    const res = await fetch(host + route, {redirect:'error', signal:AbortSignal.timeout(30000)});
    assert.equal(res.status, 200, route);
    const html = await res.text();
    pageFingerprint(html, origin + route, host === origin ? res.headers.get('x-robots-tag') ?? '' : '');
    assert.ok(html.includes('id="budgets-application-mobile"') && html.includes(regionalNavigationAssetPath), route);
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  assert.ok(process.argv.length === 4 && ['--prepare','--dry-run'].includes(process.argv[2]));
  await prepareStaticDelta({baseId:process.argv[3], dryRun:process.argv[2] === '--dry-run',
    compose, applyDelta:applyRegionalMobileDelta, checkPages:checkRegionalMobilePages, receiptFile, titlePrefix});
}
