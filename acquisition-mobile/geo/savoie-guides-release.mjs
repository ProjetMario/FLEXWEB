import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp, mkdir, readFile, rm} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {parse} from 'parse5';
import {updatePageSitemaps} from '../assistant-offre/sitemap.mjs';
import {rawFile} from '../catalogue/netlify.mjs';
import {edgeFolder, readSite} from '../redesign/contact/delta.mjs';
import {prepareStaticDelta} from '../redesign/contact/prepare-static-delta.mjs';
import {filePath, sha, site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {priceTiers} from '../src/data/pricing.mjs';
import {pageFingerprint} from '../../scripts/seo/indexnow-submit.mjs';
import {buildGuides, guideSlugs, revision} from './build-savoie-guides.mjs';

export const titlePrefix = 'Tarifs des guides de Savoie — ';
export const receiptFile = new URL('./savoie-guides-preview.json', import.meta.url);
const root = fileURLToPath(new URL('../../', import.meta.url));
const origin = 'https://flex-web.fr';
const routes = guideSlugs.map(slug => '/journal/' + slug + '/');
const indexPath = '/sitemap.xml', childPath = '/sitemaps/principal-1.xml';
const dictionaryPaths = routes.map(route => {
  const key = createHash('sha256').update(route).digest('hex').slice(0, 16);
  return '/language-assets/data/fr-en/page-' + key + '.json';
});
const mandatoryPaths = [...routes.map(filePath), ...dictionaryPaths, childPath];

const attr = (node, key) => node.attrs?.find(a => a.name === key)?.value;
const textOf = node => node.value ?? (node.childNodes ?? []).map(textOf).join('');
function elements(node, result = []) {
  if (node.tagName) result.push(node);
  for (const child of node.childNodes ?? []) elements(child, result);
  return result;
}

function guideParts(html, route) {
  const nodes = elements(parse(html, {sourceCodeLocationInfo:true}));
  const one = (predicate, label) => {
    const found = nodes.filter(predicate);
    assert.equal(found.length, 1, route + ' ' + label);
    return found[0];
  };
  const graphOf = node => node.tagName === 'script' && attr(node,'type') === 'application/ld+json'
    ? JSON.parse(textOf(node))['@graph'] : undefined;
  const graph = one(node => graphOf(node)?.some(s => s['@type'] === 'Article'), 'article JSON-LD');
  const schemas = graphOf(graph);
  const article = one(n => n.tagName === 'article', 'article');
  const descriptions = ['description','og:description','twitter:description'].map(name =>
    one(n => n.tagName === 'meta' && (attr(n,'name') ?? attr(n,'property')) === name, name));
  const canonical = one(n => n.tagName === 'link' && attr(n,'rel') === 'canonical', 'canonical');
  assert.equal(attr(canonical, 'href'), origin + route);
  const heading = one(n => n.tagName === 'h1', 'h1');
  return {nodes:[article, graph, ...descriptions], article, schemas, heading:textOf(heading)};
}

// Transplant only editorial markup into the exact live template (including its original assets).
export function replaceGuide(original, compiled, route) {
  assert.ok(routes.includes(route));
  const current = guideParts(original, route), next = guideParts(compiled, route);
  const articleData = parts => parts.schemas.find(s => s['@type'] === 'Article');
  assert.equal(current.heading, next.heading);
  assert.equal(articleData(current).datePublished, articleData(next).datePublished);
  assert.equal(articleData(next).dateModified, revision);
  const content = textOf(next.article).replace(/\s+/gu, ' ').toLowerCase();
  for (const tier of priceTiers.web) {
    assert.ok(content.includes(tier.name.fr.toLowerCase()) && content.includes(tier.price.fr.toLowerCase()), route + ' ' + tier.id);
  }
  assert.ok(elements(next.article).some(n => n.tagName === 'a' && attr(n, 'href') === '/demarrer/?service=site'), route + ' website quote');
  const edits = current.nodes.map((node, i) => {
    const {startOffset, endOffset} = node.sourceCodeLocation;
    const loc = next.nodes[i].sourceCodeLocation;
    return {startOffset, endOffset, value:compiled.slice(loc.startOffset, loc.endOffset)};
  });
  let html = original;
  for (const edit of edits.sort((a,b) => b.startOffset - a.startOffset)) {
    html = html.slice(0,edit.startOffset) + edit.value + html.slice(edit.endOffset);
  }
  return html;
}

async function compiledPages() {
  const parent = join(root, '.cms');
  await mkdir(parent, {recursive:true});
  const output = await mkdtemp(join(parent, 'guide-html-'));
  try {
    await buildGuides(output);
    return new Map(await Promise.all(routes.map(async route =>
      [route, await readFile(join(output, filePath(route)), 'utf8')])));
  } finally {
    await rm(output, {recursive:true, force:true});
  }
}

async function compose(read, compiled) {
  const blobs = new Map();
  for (const [i, route] of routes.entries()) {
    const path = filePath(route);
    const original = (await read(path)).toString();
    const html = replaceGuide(original, compiled.get(route), route);
    assert.notEqual(html, original, 'Guide already matches: ' + route);
    assert.equal(replaceGuide(html, compiled.get(route), route), html);
    blobs.set(path, Buffer.from(html));

    const dictionary = dictionaryPaths[i];
    const current = JSON.parse((await read(dictionary)).toString());
    const reviewed = JSON.parse(await readFile(join(root,'public',dictionary),'utf8'));
    for (const translation of Object.values(reviewed)) assert.equal(typeof translation, 'string', dictionary);
    // Keep entries unique to deployed pages, including older spelling still in cached HTML.
    blobs.set(dictionary, Buffer.from(JSON.stringify({...current,...reviewed}) + '\n'));
  }
  const before = {childXML:(await read(childPath)).toString(), indexXML:(await read(indexPath)).toString()};
  let xml = before;
  for (const route of routes) xml = updatePageSitemaps({route, childPath, date:revision, ...xml});
  if (xml.childXML !== before.childXML) blobs.set(childPath, Buffer.from(xml.childXML));
  if (xml.indexXML !== before.indexXML) blobs.set(indexPath, Buffer.from(xml.indexXML));
  return blobs;
}

export function applySavoieDelta(source, receipt) {
  assert.equal(receipt.site, site);
  assert.match(receipt.edge, /^[a-f0-9]{64}$/);
  assert.ok(source[edgeFolder + 'manifest.json'] && source[edgeFolder + receipt.edge + '.eszip']);
  assert.equal(receipt.before, digestOf(source));
  for (const path of mandatoryPaths) assert.ok(receipt.changes[path], path);
  const files = {...source};
  for (const [path, {from,to}] of Object.entries(receipt.changes)) {
    assert.ok(mandatoryPaths.includes(path) || path === indexPath, path);
    assert.ok(source[path] && from === source[path] && to !== from, path);
    assert.match(to, /^[a-f0-9]{40}$/);
    files[path] = to;
  }
  assert.equal(digestOf(files),receipt.after);
  return files;
}

export async function checkSavoiePages(host, files, receipt, compiled) {
  const preview = 'https://' + receipt.preview + '--flex-webb.netlify.app';
  assert.ok([origin, preview].includes(host));
  const deploy = host === origin ? (await readSite()).published_deploy : {id:receipt.preview};
  if (host === origin) assert.equal(deploy.title, titlePrefix + receipt.after);
  const expected = await compose(path => rawFile(receipt.base, path), compiled ?? await compiledPages());
  assert.deepEqual([...expected.keys()].sort(), Object.keys(receipt.changes).sort());
  for (const [path, bytes] of expected) assert.equal(sha(bytes), files[path], path);
  for (const path of [...routes, ...dictionaryPaths, childPath, indexPath]) {
    const res = await fetch(host + path, {redirect:'error', signal:AbortSignal.timeout(30000)});
    assert.equal(res.status,200,path);
    if (!routes.includes(path)) {
      assert.equal(sha(Buffer.from(await res.arrayBuffer())), files[path], path);
      continue;
    }
    const raw = await rawFile(deploy.id, filePath(path));
    assert.equal(sha(raw), files[filePath(path)]);
    const html = await res.text();
    pageFingerprint(html, origin + path, host === origin ? res.headers.get('x-robots-tag') ?? '' : '');
    const served = guideParts(html, path);
    const target = guideParts(expected.get(filePath(path)).toString(), path);
    assert.equal(textOf(served.article), textOf(target.article));
    assert.deepEqual(served.schemas, target.schemas);
    for (let i=2;i<target.nodes.length;i++) assert.equal(attr(served.nodes[i],'content'),attr(target.nodes[i],'content'));
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  assert.ok(['--prepare','--dry-run'].includes(process.argv[2]));
  const compiled = await compiledPages();
  await prepareStaticDelta({baseId:process.argv[3], dryRun:process.argv[2] === '--dry-run',
    compose:read => compose(read, compiled), applyDelta:applySavoieDelta,
    checkPages:(host,files,receipt) => checkSavoiePages(host,files,receipt,compiled),
    receiptFile,titlePrefix});
}
