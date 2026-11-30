import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {filesOf, netJSON, parallel, rawFile} from '../catalogue/netlify.mjs';
import {parseSitemap} from '../catalogue/inventory.mjs';
import {sha, filePath} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {checkReceiver, deployDelta, edgeFolder, project, readSite} from '../redesign/contact/delta.mjs';
import {applyOfferPricing, offerPriceRoutes} from '../redesign/offers/price-comparison.mjs';
import {geoResourceRoutes, updatedGeoResource} from './public-resources.mjs';
import {addQuoteDiscovery} from '../scripts/quote.mjs';
import {offersReviewed} from '../../src/data/geo/offer-summary.mjs';

export const receiptFile = new URL('./preview.json', import.meta.url);
export const titlePrefix = 'Tarifs et origine des devis — ';
const quoteRoutes = ['/demarrer/', '/demarrer/application/'];
const dictionaries = [
  '/language-assets/data/fr-en/page-30b17f71757326f6.json',
  '/language-assets/data/fr-en/page-8165419bdf39dade.json',
];
const pageRoutes = [...offerPriceRoutes, ...geoResourceRoutes];
const datedRoutes = new Set(pageRoutes.filter(route => route.endsWith('/')));
const fixedPaths = new Set([...pageRoutes, ...quoteRoutes].map(filePath).concat(dictionaries));
const sitemapPattern = /^\/sitemaps\/(?:principal|english|fiches-applications|english-applications)-\d+\.xml$/;

export function applyGeoDelta(source, receipt) {
  assert.equal(digestOf(source), receipt.before);
  const files = {...source};
  for (const [path, {from, to}] of Object.entries(receipt.changes)) {
    assert.ok(fixedPaths.has(path) || sitemapPattern.test(path) ||
      /^\/_astro\/(?:startapplication|startproject|quotediscovery)\.[a-f0-9]{16}\.js$/.test(path), path);
    if (!path.startsWith('/_astro/')) assert.ok(source[path], path);
    assert.equal(source[path] ?? null, from, path);
    assert.match(to, /^[0-9a-f]{40}$/);
    assert.notEqual(from, to, path);
    files[path] = to;
  }
  for (const path of fixedPaths) assert.ok(receipt.changes[path], 'Contenu attendu : '+path);
  assert.equal(digestOf(files), receipt.after);
  return files;
}

export function refreshDates(xml, found) {
  return xml.replace(/<url>[\s\S]*?<\/url>/g, entry => {
    const loc = entry.match(/<loc>https:\/\/flex-web\.fr(\/[^<]*)<\/loc>/)?.[1];
    if (!datedRoutes.has(loc)) return entry;
    assert.ok(!found.has(loc), 'URL présente deux fois : '+loc);
    found.add(loc);
    const tag = '<lastmod>'+offersReviewed+'</lastmod>';
    return entry.includes('<lastmod>') ? entry.replace(/<lastmod>[^<]*<\/lastmod>/, tag) : entry.replace('</loc>', '</loc>'+tag);
  });
}

async function prepare() {
  const live = (await readSite()).published_deploy;
  const base = await netJSON('/deploys/'+live.id);
  assert.ok(live.locked && base.state==='ready' && base.edge_functions_present);
  const source = await filesOf(base.id), blobs = new Map(), changes = {};
  const read = async path => {
    path = path.toLowerCase();
    const bytes = await rawFile(base.id, path);
    assert.equal(sha(bytes), source[path], path);
    return bytes;
  };
  function stage(path, bytes) {
    path = path.toLowerCase();
    const to = sha(bytes);
    if (to===source[path]) return;
    if (changes[path]) assert.equal(changes[path].to, to, 'Collision : '+path);
    blobs.set(path, bytes);
    changes[path] = {from:source[path]??null, to};
  }
  await parallel(pageRoutes, 5, async route => {
    const path=filePath(route), html=(await read(path)).toString();
    const next = offerPriceRoutes.includes(route) ? applyOfferPricing(html,route) : updatedGeoResource(route,html);
    stage(path, Buffer.from(next));
  });
  for (const route of quoteRoutes) {
    const path = filePath(route);
    for (const [name, bytes] of await addQuoteDiscovery(path,(await read(path)).toString(),read)) stage(name, bytes);
  }
  for (const path of dictionaries) stage(path, await readFile(new URL('../../public'+path, import.meta.url)));
  const found = new Set();
  await parallel(Object.keys(source).filter(p => sitemapPattern.test(p)), 5, async path => {
    const xml=(await read(path)).toString(), next=refreshDates(xml,found);
    if (next!==xml) {
      assert.deepEqual(parseSitemap(next).map(e=>e.loc),parseSitemap(xml).map(e=>e.loc));
      stage(path, Buffer.from(next));
    }
  });
  assert.deepEqual(found, datedRoutes);
  const {bundles} = JSON.parse(await read(edgeFolder+'manifest.json'));
  assert.equal(bundles.length,1);
  const edge = bundles[0].asset.replace(/\.eszip$/,'');
  const output = {...source, ...Object.fromEntries(Object.entries(changes).map(([p,c])=>[p,c.to]))};
  const receipt = {base:base.id, before:digestOf(source), after:digestOf(output), edge, changes};
  applyGeoDelta(source, receipt);
  if (process.argv.includes('--verify-receipt')) {
    const approved=JSON.parse(await readFile(receiptFile,'utf8'));
    assert.deepEqual({...approved,preview:undefined},{...receipt,preview:undefined},'Les fichiers préparés et le reçu diffèrent');
    console.log('Contenu du correctif reproductible sur la version de production');
    return;
  }
  console.log('Base',base.id,'fichiers conservés',Object.keys(source).length,'modifiés ou ajoutés',Object.keys(changes).length);
  await checkReceiver();
  const drafts = await netJSON(project+'/deploys?per_page=50');
  const existing = drafts.find(d=>d.title===titlePrefix+receipt.after && d.state==='ready' && d.context==='deploy-preview');
  const draft = existing ?? await deployDelta({base,receipt,files:output,draft:true,baseHasEdge:true,titlePrefix,
    getBytes:path=>blobs.get(path)??read(path)});
  receipt.preview=draft.id;
  await writeFile(receiptFile,JSON.stringify(receipt,null,2)+'\n');
  assert.equal((await readSite()).published_deploy.id,base.id);
  console.log('Aperçu https://'+draft.id+'--flex-webb.netlify.app');
}
if (process.argv[1]===fileURLToPath(import.meta.url)) await prepare();
