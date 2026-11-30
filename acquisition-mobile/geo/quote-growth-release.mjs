import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile, writeFile, rename} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {filesOf, netJSON, rawFile} from '../catalogue/netlify.mjs';
import {parseSitemap} from '../catalogue/inventory.mjs';
import {filePath, sha, site} from '../scripts/baseline.mjs';
import {digestOf, functionPayload} from '../scripts/deploys.mjs';
import {checkReceiver, deployDelta, edgeFolder, project, readSite, sha256} from '../redesign/contact/delta.mjs';
import {quoteEntryRoutes, applyQuoteEntry} from './quote-entry.mjs';
import {quoteGrowthDictionaryPath, applyQuoteGrowthDictionary} from './quote-growth-language.mjs';

export const receiptFile = new URL('./quote-growth-preview.json', import.meta.url);
export const titlePrefix = 'Tarifs locaux, applications et demandes de devis — ';
const archiveBase = '6b0d61e2878c49400408ab31';
const revision = '2026-11-30';
const configs = {
  pricing: {
    file:'Flex-Web-tarifs-locaux-FR-CH/pages-corrigees-pour-comparaison.zip', count:229,
    zip:'8bdb357ba6356bd63c48ce973692947885f0b0806e3de927cf94f248533ba5ad',
    manifest:'046d2c4057407886b63c88c0c5f125f52dcdc7f0ab68e3c8cadeb0de5a9d7c3a',
  },
  mobile: {
    file:'Flex-Web-differentiel-parcours-mobile.zip', count:9,
    zip:'53e1ef3b8f742d4a8054609f0a483587f52eda4e4757d171915fa37430ca03b3',
    manifest:'659453b2c9aa299fa31c1f74c8a62486cc9a44f9053898a251eb75ff4e8a9426',
  },
};
const children = ['/sitemaps/territoires-1.xml','/sitemaps/principal-1.xml','/sitemaps/english-1.xml'];
const ctaFiles = new Set(quoteEntryRoutes.map(filePath));
const hash = /^[0-9a-f]{40}$/;

function verifiedArchiveRows(name, rows) {
  const cfg = configs[name];
  assert.equal(rows.length, cfg.count, name);
  assert.equal(sha256(Buffer.from(JSON.stringify(rows))), cfg.manifest, 'Unapproved archive file manifest: ' + name);
  return rows;
}

function sortedRows(files) {
  return Object.entries(files).map(([path, entry]) => [path.toLowerCase(),entry.before,entry.after])
    .sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0);
}

export async function readQuoteGrowthArchives(downloads = join(homedir(), 'Downloads')) {
  const archives = {}, blobs = new Map();
  for (const [name, cfg] of Object.entries(configs)) {
    const path = join(downloads, cfg.file);
    assert.equal(sha256(await readFile(path)), cfg.zip, 'Unexpected ZIP checksum: ' + name);
    const unzip = (...args) => execFileSync('unzip', args, {maxBuffer:4 * 1024 * 1024});
    const contents = JSON.parse(unzip('-p',path,'manifest.json'));
    assert.equal(contents.base, archiveBase, name);
    archives[name] = verifiedArchiveRows(name, sortedRows(contents.files));
    const members = unzip('-Z1',path).toString().trimEnd().split('\n').sort();
    assert.deepEqual(members, ['manifest.json',...Object.keys(contents.files).map(p => p.slice(1))].sort(), name);
    for (const [original, {after}] of Object.entries(contents.files)) {
      const key = original.toLowerCase();
      assert.ok(!blobs.has(key), 'Duplicate archive member: ' + key);
      const bytes = unzip('-p',path,original.slice(1));
      assert.equal(sha(bytes), after, key);
      blobs.set(key, bytes);
    }
  }
  return {archives, blobs};
}

// The approved ZIP inventories are hashed separately from the final files because two
// city pages subsequently receive the quote CTA. The Netlify manifest uses lowercase keys.
export function applyQuoteGrowthDelta(source, receipt) {
  assert.equal(receipt.site, site);
  assert.equal(receipt.archiveBase, archiveBase);
  assert.equal(receipt.before, digestOf(source), 'Base inventory changed');
  assert.match(receipt.edge, /^[0-9a-f]{64}$/);
  assert.ok(source[edgeFolder + receipt.edge + '.eszip'] && source[edgeFolder + 'manifest.json'], 'Edge files missing');
  // Netlify retains this site's netlify.toml and reports processed rules separately.
  // deployDelta also compares the processed redirects and headers with the base.
  assert.ok(source['/netlify.toml'], 'Missing routing configuration');
  const files = {...source};
  const approved = new Set([...ctaFiles, ...children, '/sitemap.xml', quoteGrowthDictionaryPath]);
  for (const name of Object.keys(configs)) {
    for (const [path, from, zipHash] of verifiedArchiveRows(name, receipt.archives[name])) {
      assert.equal(source[path] ?? null, from, 'ZIP base mismatch: ' + path);
      approved.add(path);
      const change = receipt.changes[path];
      assert.ok(change, 'Missing ZIP file: ' + path);
      if (!ctaFiles.has(path)) assert.equal(change.to, zipHash, path);
    }
  }
  for (const path of [...ctaFiles,quoteGrowthDictionaryPath]) assert.ok(receipt.changes[path], 'Missing quote change: ' + path);
  for (const [path, {from,to}] of Object.entries(receipt.changes)) {
    assert.ok(approved.has(path) && path === path.toLowerCase(), path);
    if (from === null) assert.equal(path, '/_astro/startapplication.3b1263e64352c7dc.js');
    assert.equal(source[path] ?? null, from, path);
    assert.match(to, hash);
    assert.notEqual(to, from, path);
    files[path] = to;
  }
  assert.equal(Object.keys(files).length, Object.keys(source).length + 1);
  assert.equal(receipt.after, digestOf(files), 'Final inventory mismatch');
  return files;
}

function updateDates(xml, index, targets, seen) {
  const entries = parseSitemap(xml, index);
  const pattern = index ? /<sitemap>[\s\S]*?<\/sitemap>/g : /<url>[\s\S]*?<\/url>/g;
  const result = xml.replace(pattern, entry => {
    const loc = entry.match(/<loc>https:\/\/flex-web\.fr(\/[^<]*)<\/loc>/)?.[1];
    if (!targets.has(loc)) return entry;
    assert.ok(!seen.has(loc), 'Duplicate sitemap entry: ' + loc);
    seen.add(loc);
    if (entry.includes('<lastmod>')) return entry.replace(/<lastmod>[^<]*<\/lastmod>/, '<lastmod>' + revision + '</lastmod>');
    return index ? entry : entry.replace('</loc>', '</loc><lastmod>' + revision + '</lastmod>');
  });
  assert.deepEqual(parseSitemap(result,index), entries.map(item => {
    const route = new URL(item.loc).pathname;
    return targets.has(route) && (!index || item.lastmod) ? {...item,lastmod:revision} : item;
  }));
  return result;
}

export async function composeQuoteGrowth({base, source, read, downloads}) {
  const {archives, blobs} = await readQuoteGrowthArchives(downloads);
  const readOriginal = async path => {
    assert.ok(source[path], 'Missing base file: ' + path);
    const bytes = await read(path);
    assert.equal(sha(bytes), source[path], path);
    return bytes;
  };
  for (const rows of Object.values(archives)) {
    for (const [path, from] of rows) assert.equal(source[path] ?? null, from, 'Base differs from reviewed ZIP: ' + path);
  }
  for (const route of quoteEntryRoutes) {
    const path = filePath(route), original = blobs.get(path) ?? await readOriginal(path);
    const html = applyQuoteEntry(original.toString(), route);
    assert.equal(applyQuoteEntry(html, route), html, path);
    blobs.set(path, Buffer.from(html));
  }
  const dictionary = applyQuoteGrowthDictionary((await readOriginal(quoteGrowthDictionaryPath)).toString());
  blobs.set(quoteGrowthDictionaryPath,Buffer.from(dictionary));
  const dated = new Set([...blobs.keys()].filter(p => p.endsWith('/index.html') && !p.startsWith('/demarrer/')).map(p => p.slice(0,-'index.html'.length)));
  const seen = new Set(), changedChildren = new Set();
  for (const path of children) {
    const xml = (await readOriginal(path)).toString(), next = updateDates(xml,false,dated,seen);
    if (xml !== next) {
      changedChildren.add(path);
      blobs.set(path,Buffer.from(next));
    }
  }
  assert.deepEqual(seen,dated,'Expected public pages not found in the sitemap');
  const index = (await readOriginal('/sitemap.xml')).toString(), foundChildren = new Set();
  const nextIndex = updateDates(index,true,changedChildren,foundChildren);
  assert.deepEqual(foundChildren,changedChildren);
  if (index !== nextIndex) blobs.set('/sitemap.xml',Buffer.from(nextIndex));

  const manifest = JSON.parse(await readOriginal(edgeFolder+'manifest.json'));
  assert.equal(manifest.bundles.length,1);
  const edge = manifest.bundles[0].asset.replace(/\.eszip$/,'');
  assert.match(edge,/^[0-9a-f]{64}$/);
  assert.equal(sha256(await readOriginal(edgeFolder+edge+'.eszip')),edge);
  const changes = {};
  for (const [path, bytes] of blobs) {
    const to = sha(bytes), from = source[path] ?? null;
    if (to !== from) changes[path] = {from,to};
  }
  const after = {...source,...Object.fromEntries(Object.entries(changes).map(([k,v]) => [k,v.to]))};
  const receipt = {site, base, archiveBase, edge, before:digestOf(source), after:digestOf(after), archives, changes};
  const files = applyQuoteGrowthDelta(source,receipt);
  return {receipt,files,getBytes:async path => blobs.get(path) ?? await readOriginal(path)};
}

async function run(mode) {
  assert.equal(site,'5f0ec4e5-fe16-4ef3-8380-9b8aff26edbb');
  const live = (await readSite()).published_deploy;
  const base = await netJSON('/deploys/'+live.id);
  assert.equal(base.site_id,site);
  assert.ok(live.locked && base.state === 'ready' && base.edge_functions_present);
  const {receipt,files,getBytes} = await composeQuoteGrowth({base:base.id,source:await filesOf(base.id),read:path=>rawFile(base.id,path),downloads:process.env.FLEXWEB_QUOTE_ARCHIVES});
  console.log('Catalogue', Object.keys(files).length, 'fichiers ; correctif', Object.keys(receipt.changes).length, 'fichiers :', receipt.after);
  await checkReceiver();
  if (mode === '--dry-run') return;
  assert.equal((await readSite()).published_deploy.id,base.id,'Publication concurrente');
  const drafts = await netJSON(project+'/deploys?per_page=50');
  const previous = drafts.find(d => d.title === titlePrefix+receipt.after && d.state === 'ready' && d.context === 'deploy-preview');
  const draft = previous ? await netJSON('/deploys/'+previous.id) :
    await deployDelta({base,receipt,files,draft:true,baseHasEdge:true,titlePrefix,getBytes});
  assert.equal(draft.site_id,site);
  assert.deepEqual(functionPayload(draft),functionPayload(base));
  assert.equal(digestOf(await filesOf(draft.id)),receipt.after,'Preview differs from prepared manifest');
  assert.equal(sha256(await rawFile(draft.id,edgeFolder+receipt.edge+'.eszip')),receipt.edge);
  assert.equal((await readSite()).published_deploy.id,base.id,'Live deploy changed');
  receipt.preview = draft.id;
  const temporary = new URL('./quote-growth-preview.' + process.pid + '.tmp',import.meta.url);
  await writeFile(temporary, JSON.stringify(receipt,null,2)+'\n');
  await rename(temporary,receiptFile);
  console.log('Aperçu vérifié https://'+draft.id+'--flex-webb.netlify.app');
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const mode = process.argv[2];
  assert.ok(['--prepare','--dry-run'].includes(mode),'Use --dry-run (read-only) or --prepare (Netlify preview)');
  await run(mode);
}
