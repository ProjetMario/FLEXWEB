import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {pageFingerprint} from '../../scripts/seo/indexnow-submit.mjs';
import {updatePageSitemaps} from '../assistant-offre/sitemap.mjs';
import {rawFile} from '../catalogue/netlify.mjs';
import {edgeFolder, readSite} from '../redesign/contact/delta.mjs';
import {prepareStaticDelta} from '../redesign/contact/prepare-static-delta.mjs';
import {filePath, sha, site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {portfolioDate, updatePortfolioPage} from './portfolio-evidence.mjs';

export const titlePrefix = 'Fiche iOS FootNation dans le portfolio — ';
export const receiptFile = new URL('./portfolio-evidence-preview.json', import.meta.url);
const origin = 'https://flex-web.fr';
const routes = ['/realisations/', '/realisations/foot-nation/'];
const mobileCase = '/realisations/footnation/';
const childPath = '/sitemaps/principal-1.xml';
const indexPath = '/sitemap.xml';
const paths = [...routes.map(filePath), childPath, indexPath];

export function portfolioXml(childXML, indexXML) {
  let xml = {childXML, indexXML};
  for (const route of routes) {
    xml = updatePageSitemaps({route, childPath, date:portfolioDate, ...xml});
  }
  return xml;
}

function transform(original) {
  function text(path) {
    const bytes = original.get(path);
    const value = bytes.toString('utf8');
    assert.ok(Buffer.from(value).equals(bytes), 'Unexpected encoding for ' + path);
    return value;
  }
  const blobs = new Map();
  for (const route of routes) {
    const path = filePath(route), base = text(path);
    const next = updatePortfolioPage(base, route);
    assert.equal(updatePortfolioPage(next, route), next, 'Non-idempotent evidence on ' + route);
    assert.notEqual(pageFingerprint(base, origin + route), pageFingerprint(next, origin + route), 'No editorial change: ' + route);
    blobs.set(path, Buffer.from(next));
  }
  const xml = portfolioXml(text(childPath), text(indexPath));
  for (const [path, content] of [[childPath, xml.childXML], [indexPath, xml.indexXML]]) {
    const bytes = Buffer.from(content);
    if (!bytes.equals(original.get(path))) blobs.set(path, bytes);
  }
  return blobs;
}

const readFiles = async read => new Map(await Promise.all(paths.map(async path => [path, await read(path)])));

export function applyPortfolioDelta(source, receipt) {
  assert.equal(receipt.site, site);
  assert.match(receipt.base, /^[a-f0-9]{24}$/);
  assert.match(receipt.edge, /^[a-f0-9]{64}$/);
  assert.ok(source[edgeFolder + 'manifest.json'] && source[edgeFolder + receipt.edge + '.eszip']);
  assert.equal(receipt.before, digestOf(source));
  for (const route of routes) assert.ok(receipt.changes[filePath(route)], route);
  const files = {...source};
  for (const [path, {from, to}] of Object.entries(receipt.changes)) {
    assert.ok(paths.includes(path), 'Unexpected portfolio object: ' + path);
    assert.match(from, /^[a-f0-9]{40}$/);
    assert.match(to, /^[a-f0-9]{40}$/);
    assert.equal(from, source[path], path);
    assert.notEqual(from, to, path);
    files[path] = to;
  }
  assert.equal(receipt.after, digestOf(files));
  return files;
}

export async function verifyPortfolioObjects(receipt, readBase, readCandidate) {
  const [original, candidate] = await Promise.all([readFiles(readBase), readFiles(readCandidate)]);
  const updated = transform(original);
  for (const [path, before] of original) {
    const expected = updated.get(path) ?? before;
    const change = updated.has(path) ? {from:sha(before), to:sha(expected)} : undefined;
    assert.deepEqual(receipt.changes[path], change, path);
    assert.ok(expected.equals(candidate.get(path)), 'Unapproved content in ' + path);
  }
}

export async function checkPortfolioPages(host, files, receipt) {
  assert.match(receipt.preview, /^[a-f0-9]{24}$/);
  const production = host === origin;
  assert.ok(production || host === 'https://' + receipt.preview + '--flex-webb.netlify.app');
  let candidate = receipt.preview;
  if (production) {
    const active = (await readSite()).published_deploy;
    assert.equal(active.title, titlePrefix + receipt.after, 'Another publication is active');
    candidate = active.id;
  }
  const manifestPath = edgeFolder + 'manifest.json';
  const baseManifest = JSON.parse(await rawFile(receipt.base, manifestPath));
  assert.deepEqual(baseManifest.bundles.map(({asset, format}) => [asset, format]), [[receipt.edge + '.eszip', 'eszip2']]);
  await verifyPortfolioObjects(receipt, path => rawFile(receipt.base, path), path => rawFile(candidate, path));
  await Promise.all([...routes, mobileCase, childPath, indexPath].map(async path => {
    const response = await fetch(host + path, {redirect:'error', signal:AbortSignal.timeout(30000)});
    assert.equal(response.status, 200, path);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (path === childPath || path === indexPath) {
      assert.equal(sha(bytes), files[path], path);
      return;
    }
    assert.match(response.headers.get('content-type') ?? '', /^text\/html\b/i, path);
    const html = bytes.toString();
    pageFingerprint(html, origin + path, production ? response.headers.get('x-robots-tag') ?? '' : '');
    if (routes.includes(path)) assert.ok(updatePortfolioPage(html, path) === html, 'Missing evidence in public HTML: ' + path);
  }));
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  assert.ok(['--prepare', '--dry-run'].includes(process.argv[2]));
  await prepareStaticDelta({baseId:process.argv[3], dryRun:process.argv[2] === '--dry-run',
    compose: async read => transform(await readFiles(read)),
    applyDelta:applyPortfolioDelta, checkPages:checkPortfolioPages, receiptFile, titlePrefix});
}
