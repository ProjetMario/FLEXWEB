import assert from 'node:assert/strict';
import {readFile, writeFile, rename} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {filesOf, netJSON, rawFile} from '../catalogue/netlify.mjs';
import {parseSitemap} from '../catalogue/inventory.mjs';
import {filePath, sha, site} from '../scripts/baseline.mjs';
import {assertFunctions, digestOf} from '../scripts/deploys.mjs';
import {checkReceiver, deployDelta, edgeFolder, project, readSite, sha256} from '../redesign/contact/delta.mjs';

export const receiptFile = new URL('./mobile-tier-preview.json',import.meta.url);
export const titlePrefix = 'Formules mobiles et devis France–Suisse — ';
const expectedBase = '6b0d95e26823ca32d0b6ea72';
const form = '/demarrer/application/index.html';
const formDictionary = '/language-assets/data/fr-en/page-8165419bdf39dade.json';
const oldBundle = '/_astro/startapplication.3b1263e64352c7dc.js';
const htmlPaths = ['/creation-application-mobile/index.html','/en/applications/index.html','/pricing/index.html','/en/pricing/index.html',form];
const bundlePattern = /^\/_astro\/startapplication\.([0-9a-f]{16})\.js$/;

export function applyMobileTierDelta(source, receipt) {
  assert.equal(receipt.site,site);
  assert.equal(receipt.base,expectedBase);
  assert.equal(receipt.before,digestOf(source),'Unexpected base inventory');
  assert.match(receipt.edge,/^[0-9a-f]{64}$/);
  assert.ok(source[edgeFolder+'manifest.json'] && source[edgeFolder+receipt.edge+'.eszip'] && source[oldBundle]);
  assert.match(receipt.bundleSha256,/^[0-9a-f]{64}$/);
  const bundle = '/_astro/startapplication.'+receipt.bundleSha256.slice(0,16)+'.js';
  assert.deepEqual(Object.keys(receipt.changes).sort(),[...htmlPaths,formDictionary,bundle].sort(),'Only the five pages, their form dictionary and one new application component may change');
  const result = {...source};
  for (const [path,{from,to}] of Object.entries(receipt.changes)) {
    if (path === bundle) {
      assert.ok(!Object.hasOwn(source,path),'New bundle path already exists');
      assert.equal(from,null,path);
    } else {
      assert.match(from,/^[0-9a-f]{40}$/);
      assert.equal(source[path],from,path);
    }
    assert.match(to,/^[0-9a-f]{40}$/);
    assert.notEqual(from,to,path);
    result[path] = to;
  }
  assert.equal(receipt.after,digestOf(result),'Unexpected output inventory');
  return result;
}

async function compose(base,source) {
  const {mobileBudgetLinkRoutes,applyMobileBudgetLinks} = await import('../redesign/offers/price-comparison.mjs');
  const {applyMobileQuoteOffer} = await import('../scripts/quote.mjs');
  const {applyPricingSwissFaq} = await import('./pricing-swiss-faq.mjs');
  const original = async path => {
    path = path.toLowerCase();
    assert.ok(source[path], 'File missing from base: ' + path);
    const bytes = await rawFile(base.id,path);
    assert.equal(sha(bytes),source[path],path);
    return bytes;
  };
  const blobs = new Map();
  for (const route of mobileBudgetLinkRoutes) {
    const path = filePath(route), html = (await original(path)).toString();
    const render = input => {
      const cards = applyMobileBudgetLinks(input,route);
      return route.endsWith('/pricing/') ? applyPricingSwissFaq(cards,route) : cards;
    };
    const rendered = render(html);
    assert.equal(render(rendered),rendered,'Non-idempotent pricing page: ' + path);
    blobs.set(path,Buffer.from(rendered));
  }
  // Both FAQ pages were already revised on this same date. Keep the existing XML byte-for-byte.
  for (const [path,route] of [['/sitemaps/principal-1.xml','/pricing/'],['/sitemaps/english-1.xml','/en/pricing/']]) {
    const entries = parseSitemap((await original(path)).toString()).filter(e=>e.loc==='https://flex-web.fr'+route);
    assert.deepEqual(entries.map(e=>e.lastmod),['2026-11-30'],path+' '+route);
  }
  const html = (await original(form)).toString();
  const updated = await applyMobileQuoteOffer(form,html,original);
  assert.equal(updated.size,3);
  let bundleSha256;
  for (const [name,bytes] of updated) {
    const path = name.toLowerCase();
    if (path===formDictionary) {
      const dictionary = JSON.parse(await original(formDictionary));
      assert.deepEqual(JSON.parse(bytes),{...dictionary,Essentielle:'Essential'},'Unexpected form translations');
    } else if (path!==form) {
      bundleSha256 = sha256(bytes);
      assert.equal(path.match(bundlePattern)?.[1],bundleSha256.slice(0,16),name);
      assert.ok(updated.get(form).toString().includes('component-url="'+name+'"'),'Updated form must load the new bundle');
    }
    blobs.set(path,bytes);
  }
  const edgeManifest = JSON.parse(await original(edgeFolder+'manifest.json'));
  assert.equal(edgeManifest.bundles.length,1);
  const edge = edgeManifest.bundles[0].asset.match(/^([0-9a-f]{64})\.eszip$/)?.[1];
  assert.ok(edge);
  const edgePath = edgeFolder+edge+'.eszip';
  const edgeBytes = await original(edgePath);
  assert.equal(sha256(edgeBytes),edge);
  const changes = Object.fromEntries([...blobs].map(([p,bytes])=>[p,{from:source[p]??null,to:sha(bytes)}]));
  const output = {...source,...Object.fromEntries(Object.entries(changes).map(([p,c])=>[p,c.to]))};
  const receipt = {site,base:base.id,before:digestOf(source),after:digestOf(output),edge,bundleSha256,changes};
  const files = applyMobileTierDelta(source,receipt);
  return {receipt,files,getBytes:async path=>blobs.get(path) ?? (path===edgePath ? edgeBytes : await original(path))};
}

async function run(mode, pinnedBase) {
  assert.equal(pinnedBase,expectedBase,'Pass the expected production deploy ID');
  const active = (await readSite()).published_deploy;
  assert.equal(active.id,pinnedBase,'Another version is in production');
  assert.ok(active.locked);
  const base = await netJSON('/deploys/'+pinnedBase);
  assert.equal(base.site_id,site);
  assert.ok(base.context === 'production' && base.state === 'ready' && base.edge_functions_present);
  const source = await filesOf(base.id);
  const prior = JSON.parse(await readFile(new URL('../language/contact-draft-preview.json',import.meta.url),'utf8'));
  assert.equal(digestOf(source),prior.after,'Base does not match the previously verified contact release');
  const {receipt,files,getBytes} = await compose(base,source);
  await checkReceiver();
  console.log('Inventaire complet',Object.keys(files).length,'fichiers ; correctif',Object.keys(receipt.changes).length,receipt.after);
  if (mode==='--dry-run') return;
  assert.equal((await readSite()).published_deploy.id,pinnedBase);
  const previews = await netJSON(project+'/deploys?per_page=50');
  const existing = previews.find(d=>d.context==='deploy-preview' && d.state==='ready' && d.title===titlePrefix+receipt.after);
  const draft = existing ? await netJSON('/deploys/'+existing.id) : await deployDelta({
    base,receipt,files,draft:true,getBytes,baseHasEdge:true,titlePrefix
  });
  assert.equal(draft.site_id,site);
  assert.equal(draft.state,'ready');
  assert.equal(draft.context,'deploy-preview');
  assertFunctions(base,draft);
  const rules = d => d.summary.messages.filter(m=>/redirect rules|header rule/i.test(m.title)).map(m=>[m.title,m.type]).sort();
  assert.deepEqual(rules(draft),rules(base));
  assert.equal(digestOf(await filesOf(draft.id)),receipt.after,'Netlify preview differs from the prepared inventory');
  assert.equal(sha256(await rawFile(draft.id,edgeFolder+receipt.edge+'.eszip')),receipt.edge);
  receipt.preview = draft.id;
  const host = 'https://'+draft.id+'--flex-webb.netlify.app';
  const {checkMobileTierPages} = await import('./check-mobile-tier.mjs');
  await checkMobileTierPages(host,files,receipt);
  await checkReceiver();
  assert.equal((await readSite()).published_deploy.id,pinnedBase,'Concurrent production change');
  const tmp = new URL('./mobile-tier-preview.'+process.pid+'.tmp',import.meta.url);
  await writeFile(tmp,JSON.stringify(receipt,null,2)+'\n');
  await rename(tmp,receiptFile);
  console.log('Aperçu vérifié',host);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  assert.ok(['--prepare','--dry-run'].includes(process.argv[2]),'Use --dry-run or --prepare with the expected production deploy ID');
  await run(process.argv[2],process.argv[3] ?? process.env.FLEXWEB_MOBILE_TIER_BASE);
}
