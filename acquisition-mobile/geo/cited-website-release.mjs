import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {prepareStaticDelta} from '../redesign/contact/prepare-static-delta.mjs';
import {edgeFolder, readSite} from '../redesign/contact/delta.mjs';
import {parallel, rawFile} from '../catalogue/netlify.mjs';
import {parseSitemap} from '../catalogue/inventory.mjs';
import {filePath, sha, site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {pageFingerprint} from '../../scripts/seo/indexnow-submit.mjs';
import {websiteQuoteRevisionFor} from '../src/data/cited-website-quotes.mjs';
import {updatePageSitemaps} from '../assistant-offre/sitemap.mjs';
import pilot from './cited-website-preview.json' with {type:'json'};
import {
  applyTerritorialWebsiteQuotes, territorialWebsiteRoutes, prepareWebsiteNavigationAsset,
  websiteNavigationAssetPath, websiteNavigationSourcePath,
} from './cited-website-quotes.mjs';

export const titlePrefix = 'Choix du devis sur les 228 pages locales de création de sites — ';
export const receiptFile = new URL('./territorial-websites-preview.json', import.meta.url);
const origin = 'https://flex-web.fr';
const indexPath = '/sitemap.xml';
const childPath = '/sitemaps/territoires-1.xml';
const pagePaths = territorialWebsiteRoutes.map(filePath);
const concurrency = 6;
const navDigest = pilot.changes[websiteNavigationAssetPath].to;

export function datedSitemaps(originalChild, originalIndex) {
  const parent = parseSitemap(originalIndex,true).find(entry => entry.loc === origin + childPath);
  assert.ok(parent, 'Missing territories sitemap');
  const entries = new Map(parseSitemap(originalChild).map(entry => [entry.loc,entry]));
  let childXML = originalChild;
  let indexXML = originalIndex;
  // Update individual entry dates independently. A later modification anywhere else
  // in this sitemap must never be replaced with an earlier revision of one page.
  const reference = '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>' +
    origin + childPath + '</loc></sitemap></sitemapindex>';
  let latest;
  for (const route of territorialWebsiteRoutes) {
    const entry = entries.get(origin + route);
    assert.ok(entry, 'Missing published location: ' + route);
    const date = websiteQuoteRevisionFor(route);
    if ((entry.lastmod ?? '').slice(0,10) >= date) continue;
    ({childXML} = updatePageSitemaps({route, childPath, date, indexXML:reference, childXML}));
    if (!latest || date > latest.date) latest = {date,route};
  }
  if (latest && parent.lastmod && latest.date > parent.lastmod.slice(0,10)) {
    ({indexXML} = updatePageSitemaps({...latest,childPath,childXML:originalChild,indexXML}));
  }
  return {childXML,indexXML};
}

export async function compose(read, source) {
  const blobs = new Map();
  const navigation = prepareWebsiteNavigationAsset(await read(websiteNavigationSourcePath));
  assert.equal(navigation.path, websiteNavigationAssetPath);
  assert.equal(sha(navigation.bytes), navDigest);
  if (Object.hasOwn(source,navigation.path)) {
    assert.equal(source[navigation.path],navDigest,'The immutable navigation bundle has different bytes');
    assert.ok(navigation.bytes.equals(await read(navigation.path)),navigation.path);
  } else blobs.set(navigation.path,navigation.bytes);

  const revised = new Map();
  await parallel(territorialWebsiteRoutes, concurrency, async route => {
    const path = filePath(route);
    const bytes = await read(path);
    assert.equal(sha(bytes),source[path],path);
    const original = bytes.toString();
    const before = pageFingerprint(original, origin + route);
    const html = applyTerritorialWebsiteQuotes(original, route);
    assert.equal(applyTerritorialWebsiteQuotes(html,route),html,'Non-idempotent transform on ' + route);
    if (html !== original) {
      assert.notEqual(pageFingerprint(html,origin + route),before,route);
      revised.set(path,Buffer.from(html));
    }
  });
  // Keep the receipt deterministic regardless of network response order.
  for (const path of pagePaths) if (revised.has(path)) blobs.set(path,revised.get(path));

  const [originalChild,originalIndex] = await Promise.all([read(childPath),read(indexPath)]);
  const {childXML,indexXML} = datedSitemaps(originalChild.toString(),originalIndex.toString());
  if (childXML !== originalChild.toString()) blobs.set(childPath,Buffer.from(childXML));
  if (indexXML !== originalIndex.toString()) blobs.set(indexPath,Buffer.from(indexXML));
  return blobs;
}

export function applyDelta(source, receipt) {
  assert.equal(receipt.site,site);
  assert.equal(digestOf(source),receipt.before);
  assert.match(receipt.edge,/^[a-f0-9]{64}$/);
  assert.ok(source[edgeFolder + 'manifest.json'] && source[edgeFolder + receipt.edge + '.eszip']);
  // Only the two pages delivered by the pilot may be omitted, and only at
  // their reviewed output hashes. Every other target must appear in this delta.
  const required = pagePaths.filter(path => !pilot.changes[path] || source[path] !== pilot.changes[path].to);
  if (Object.hasOwn(source,websiteNavigationAssetPath)) assert.equal(source[websiteNavigationAssetPath],navDigest);
  else required.push(websiteNavigationAssetPath);
  const pilotShard = pilot.changes[childPath];
  if ([pilotShard.from,pilotShard.to].includes(source[childPath])) {
    assert.ok(Object.hasOwn(receipt.changes,childPath),'Missing revised territories sitemap');
  }
  const optionalXML = new Set([childPath,indexPath]);
  assert.deepEqual(Object.keys(receipt.changes).filter(path => !optionalXML.has(path)).sort(),required.sort());
  const files = {...source};
  for (const [path, {from,to}] of Object.entries(receipt.changes)) {
    if (path === websiteNavigationAssetPath) assert.equal(to,navDigest,path);
    else assert.match(from,/^[a-f0-9]{40}$/,path);
    assert.equal(from,source[path],path);
    assert.match(to,/^[a-f0-9]{40}$/,path);
    assert.notEqual(to,from,path);
    files[path] = to;
  }
  assert.equal(digestOf(files),receipt.after);
  return files;
}

export async function checkPages(host, files, receipt) {
  assert.ok([origin,'https://' + receipt.preview + '--flex-webb.netlify.app'].includes(host));
  const deploy = host === origin ? (await readSite()).published_deploy : {id:receipt.preview};
  if (host === origin) assert.equal(deploy.title,titlePrefix + receipt.after);
  const source = {...files};
  for (const [path,{from}] of Object.entries(receipt.changes)) {
    if (from === undefined) delete source[path];
    else source[path] = from;
  }
  assert.equal(digestOf(source),receipt.before);
  const expected = await compose(path => rawFile(receipt.base,path),source);
  assert.deepEqual([...expected.keys()].sort(),Object.keys(receipt.changes).sort());
  for (const [path,content] of expected) assert.equal(sha(content),files[path],path);
  for (const path of [websiteNavigationSourcePath,websiteNavigationAssetPath,childPath,indexPath]) {
    assert.equal(sha(await rawFile(deploy.id,path)),files[path],path);
    const response = await fetch(host + path,{redirect:'error',signal:AbortSignal.timeout(30000)});
    assert.equal(response.status,200,path);
    assert.equal(sha(Buffer.from(await response.arrayBuffer())),files[path],path);
  }
  await parallel(territorialWebsiteRoutes, concurrency, async route => {
    const path = filePath(route);
    assert.equal(sha(await rawFile(deploy.id,path)),files[path],path);
    const response = await fetch(host + route,{redirect:'error',signal:AbortSignal.timeout(30000)});
    assert.equal(response.status,200,route);
    const html = await response.text();
    pageFingerprint(html,origin + route,host === origin ? response.headers.get('x-robots-tag') ?? '' : '');
    assert.equal(applyTerritorialWebsiteQuotes(html,route),html,route);
  });
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  assert.ok(process.argv.length === 4 && ['--prepare','--dry-run'].includes(process.argv[2]));
  await prepareStaticDelta({baseId:process.argv[3], dryRun:process.argv[2] === '--dry-run',
    compose, applyDelta, checkPages, receiptFile, titlePrefix});
}
