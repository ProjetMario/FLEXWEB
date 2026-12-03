import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parse} from 'parse5';
import {pageFingerprint} from '../../scripts/seo/indexnow-submit.mjs';
import {updatePageSitemaps} from '../assistant-offre/sitemap.mjs';
import {rawFile} from '../catalogue/netlify.mjs';
import {edgeFolder, readSite} from '../redesign/contact/delta.mjs';
import {prepareStaticDelta} from '../redesign/contact/prepare-static-delta.mjs';
import {filePath, sha, site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {quoteDiscoveryTranslations} from './quote-discovery-reading.mjs';
import {applyQuoteDiscovery, quoteDiscoveryRoutes} from './quote-discovery.mjs';

export const titlePrefix = 'Devis site web et application mobile — ';
export const receiptFile = new URL('./quote-discovery-preview.json', import.meta.url);
const origin = 'https://flex-web.fr';
const childPath = '/sitemaps/principal-1.xml';
const indexPath = '/sitemap.xml';
const pages = new Map([
  ['/creation-site-internet/', {section: 'preparer-devis-site', quote: '/demarrer/?service=site', dictionary: '/language-assets/data/fr-en/page-3aefabb6e0ef52f6.json'}],
  ['/creation-application-mobile/', {section: 'preparer-devis-mobile', quote: '/demarrer/application/', dictionary: '/language-assets/data/fr-en/page-cefb45915132015d.json'}],
]);
assert.deepEqual([...quoteDiscoveryRoutes].sort(), [...pages.keys()].sort());

function descendants(node, match) {
  const found = match(node) ? [node] : [];
  for (const child of node.childNodes ?? []) found.push(...descendants(child, match));
  return found;
}
const attribute = (node, name) => node.attrs?.find(attr => attr.name === name)?.value;

export function verifyQuoteBlock(html, route) {
  const {section, quote} = pages.get(route);
  const blocks = descendants(parse(html), node => node.tagName === 'section' && attribute(node, 'id') === section);
  assert.equal(blocks.length, 1, route + ' section de devis');
  const links = descendants(blocks[0], node => node.tagName === 'a' && attribute(node, 'href') === quote);
  assert.ok(links.length, route + ' lien de devis');
}

export function updateReadingDictionary(original, translations) {
  const values = JSON.parse(original);
  assert.ok(Object.keys(translations).length);
  let changed = false;
  for (const [fr, en] of Object.entries(translations)) {
    assert.ok(fr.trim() && typeof en === 'string' && en.trim());
    if (Object.hasOwn(values, fr)) {
      assert.equal(values[fr], en, 'Traduction existante différente : ' + fr);
    } else {
      values[fr] = en;
      changed = true;
    }
  }
  return changed ? JSON.stringify(values) + '\n' : original;
}

export async function composeQuoteDiscovery(read) {
  const blobs = new Map();
  const originalChild = (await read(childPath)).toString('utf8');
  const originalIndex = (await read(indexPath)).toString('utf8');
  let childXML = originalChild;
  let indexXML = originalIndex;
  for (const route of quoteDiscoveryRoutes) {
    const path = filePath(route);
    const original = await read(path);
    const html = original.toString('utf8');
    assert.ok(original.equals(Buffer.from(html)), path);
    const updated = applyQuoteDiscovery(html, route);
    assert.notEqual(pageFingerprint(html, origin + route), pageFingerprint(updated, origin + route), route);
    assert.equal(applyQuoteDiscovery(updated, route), updated, route);
    verifyQuoteBlock(updated, route);
    blobs.set(path, Buffer.from(updated));
    const {dictionary} = pages.get(route);
    const originalDictionary = (await read(dictionary)).toString('utf8');
    const translated = updateReadingDictionary(originalDictionary, quoteDiscoveryTranslations[route]);
    if (translated !== originalDictionary) blobs.set(dictionary, Buffer.from(translated));
    ({childXML, indexXML} = updatePageSitemaps({route, childPath, date: '2026-12-03', childXML, indexXML}));
  }
  if (childXML !== originalChild) blobs.set(childPath, Buffer.from(childXML));
  if (indexXML !== originalIndex) blobs.set(indexPath, Buffer.from(indexXML));
  return blobs;
}

export function applyDelta(source, receipt) {
  assert.equal(receipt.site, site);
  assert.match(receipt.edge, /^[a-f0-9]{64}$/);
  assert.ok(source[edgeFolder + 'manifest.json'] && source[edgeFolder + receipt.edge + '.eszip']);
  assert.equal(digestOf(source), receipt.before);
  const required = quoteDiscoveryRoutes.map(filePath);
  const paths = Object.keys(receipt.changes);
  const optional = new Set([childPath, indexPath, ...Array.from(pages.values(), page => page.dictionary)]);
  assert.deepEqual(paths.filter(path => !optional.has(path)).sort(), required.sort());
  assert.ok(!paths.includes(indexPath) || paths.includes(childPath));
  const files = {...source};
  for (const [path, {from, to}] of Object.entries(receipt.changes)) {
    assert.match(from, /^[a-f0-9]{40}$/);
    assert.equal(from, source[path], path);
    assert.match(to, /^[a-f0-9]{40}$/);
    assert.notEqual(from, to, path);
    files[path] = to;
  }
  assert.equal(digestOf(files), receipt.after);
  return files;
}

async function get(host, path) {
  const response = await fetch(host + path, {redirect: 'error', signal: AbortSignal.timeout(30000)});
  assert.equal(response.status, 200, path);
  return response;
}

export async function checkPages(host, files, receipt) {
  assert.ok([origin, 'https://' + receipt.preview + '--flex-webb.netlify.app'].includes(host));
  const deploy = host === origin ? (await readSite()).published_deploy : {id: receipt.preview};
  if (host === origin) assert.equal(deploy.title, titlePrefix + receipt.after);
  const blobs = await composeQuoteDiscovery(path => rawFile(receipt.base, path));
  assert.deepEqual([...blobs.keys()].sort(), Object.keys(receipt.changes).sort());
  for (const [path, bytes] of blobs) {
    assert.equal(sha(bytes), files[path], path);
    assert.ok(bytes.equals(await rawFile(deploy.id, path)), path);
  }
  for (const path of [childPath, indexPath, ...Array.from(pages.values(), page => page.dictionary)]) {
    const response = await get(host, path);
    assert.equal(sha(Buffer.from(await response.arrayBuffer())), files[path], path);
  }
  for (const [route, {quote}] of pages) {
    const response = await get(host, route);
    const html = await response.text();
    pageFingerprint(html, origin + route, host === origin ? response.headers.get('x-robots-tag') ?? '' : '');
    assert.equal(applyQuoteDiscovery(html, route), html, route);
    verifyQuoteBlock(html, route);
    const formHTML = await (await get(host, quote)).text();
    const forms = descendants(parse(formHTML), node => node.tagName === 'form');
    const buttons = forms.flatMap(form => descendants(form, node => node.tagName === 'button' && attribute(node, 'type') === 'submit'));
    assert.ok(buttons.some(button => descendants(button, node => node.nodeName === '#text').some(text => /recevoir mon devis/i.test(text.value))), quote);
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  assert.ok(process.argv.length === 4 && ['--prepare', '--dry-run'].includes(process.argv[2]));
  await prepareStaticDelta({baseId: process.argv[3], dryRun: process.argv[2] === '--dry-run',
    compose: composeQuoteDiscovery, applyDelta, checkPages, receiptFile, titlePrefix});
}
