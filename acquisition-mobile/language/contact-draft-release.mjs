import assert from 'node:assert/strict';
import {readFile, writeFile, rename} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {filesOf, netJSON, rawFile} from '../catalogue/netlify.mjs';
import {sha, site} from '../scripts/baseline.mjs';
import {assertFunctions, digestOf} from '../scripts/deploys.mjs';
import {checkReceiver, deployDelta, edgeFolder, project, readSite, sha256} from '../redesign/contact/delta.mjs';

export const titlePrefix = 'Brouillon du formulaire au changement de langue — ';
export const receiptFile = new URL('./contact-draft-preview.json',import.meta.url);
const asset = '/language-assets/reader.mjs';
const localAsset = new URL('../../public' + asset,import.meta.url);

export function applyContactDraftDelta(source, receipt) {
  assert.equal(receipt.site,site);
  assert.match(receipt.base,/^[0-9a-f]{24}$/);
  assert.equal(digestOf(source),receipt.before,'Base manifest differs');
  assert.deepEqual(Object.keys(receipt.changes),[asset],'Only the existing language reader may change');
  const {from,to} = receipt.changes[asset];
  assert.match(from,/^[0-9a-f]{40}$/);
  assert.match(to,/^[0-9a-f]{40}$/);
  assert.equal(source[asset],from,asset);
  assert.notEqual(to,from,'Reader already matches the target');
  assert.match(receipt.edge,/^[0-9a-f]{64}$/);
  assert.ok(source[edgeFolder+'manifest.json'] && source[edgeFolder+receipt.edge+'.eszip']);
  const result = {...source,[asset]:to};
  assert.equal(digestOf(result),receipt.after,'Final manifest differs');
  return result;
}

export async function checkContactDraftAsset(host, files, receipt) {
  const expected = receipt.changes[asset].to;
  assert.equal(files[asset],expected);
  const get = async path => {
    const response = await fetch(new URL(path,host),{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(35000)});
    assert.equal(response.status,200,path);
    return response;
  };
  const response = await get(asset);
  assert.equal(sha(Buffer.from(await response.arrayBuffer())),expected,'Public reader differs from approved bytes');
  await Promise.all(['/contact/','/en/contact/','/demarrer/','/demarrer/application/'].map(async path => {
    const html = await (await get(path)).text();
    assert.ok(html.includes('src="'+asset+'"'),path+' is missing the language reader');
    assert.match(html,path.endsWith('/contact/') ? /<iframe\b[^>]*\bsrc=/i : /<form\b/i,path);
  }));
}

async function prepare(expectedBase) {
  assert.match(expectedBase ?? '',/^[0-9a-f]{24}$/,'An expected production deploy ID is required');
  const current = (await readSite()).published_deploy;
  assert.equal(current.id,expectedBase,'The active deploy no longer matches the expected production');
  assert.ok(current.locked,'The production deploy must be locked');
  const base = await netJSON('/deploys/'+expectedBase);
  assert.equal(base.site_id,site);
  assert.equal(base.context,'production');
  assert.ok(base.state==='ready' && base.edge_functions_present);
  const source = await filesOf(expectedBase);
  const original = async path => {
    const bytes = await rawFile(expectedBase,path);
    assert.equal(sha(bytes),source[path],path);
    return bytes;
  };
  const [old,bytes,edgeConfig] = await Promise.all([original(asset),readFile(localAsset),original(edgeFolder+'manifest.json')]);
  const {bundles} = JSON.parse(edgeConfig);
  assert.equal(bundles.length,1);
  const edge = bundles[0].asset.match(/^([a-f0-9]{64})\.eszip$/)?.[1];
  assert.ok(edge,'Unexpected edge bundle');
  assert.equal(sha256(await original(edgeFolder+edge+'.eszip')),edge);
  const from = sha(old), to = sha(bytes);
  const receipt = {site,base:expectedBase,edge,before:digestOf(source),after:digestOf({...source,[asset]:to}),changes:{[asset]:{from,to}}};
  const files = applyContactDraftDelta(source,receipt);
  await checkReceiver();
  assert.equal((await readSite()).published_deploy.id,expectedBase,'Concurrent production change');
  const drafts = await netJSON(project+'/deploys?per_page=50');
  const previous = drafts.find(d => d.state==='ready' && d.context==='deploy-preview' && d.title===titlePrefix+receipt.after);
  const preview = previous ? await netJSON('/deploys/'+previous.id) : await deployDelta({
    base,receipt,files,draft:true,baseHasEdge:true,titlePrefix,getBytes:path=>path===asset ? bytes : original(path)
  });
  assert.equal(preview.site_id,site);
  assert.equal(preview.state,'ready');
  assert.equal(preview.context,'deploy-preview');
  assertFunctions(base,preview);
  assert.equal(digestOf(await filesOf(preview.id)),receipt.after,'Preview manifest differs');
  assert.equal(sha256(await rawFile(preview.id,edgeFolder+edge+'.eszip')),edge);
  const host = 'https://'+preview.id+'--flex-webb.netlify.app';
  await checkContactDraftAsset(host,files,receipt);
  await checkReceiver();
  assert.equal((await readSite()).published_deploy.id,expectedBase,'Concurrent production change');
  receipt.preview = preview.id;
  const staging = new URL('./contact-draft-preview.'+process.pid+'.tmp',import.meta.url);
  await writeFile(staging,JSON.stringify(receipt,null,2)+'\n');
  await rename(staging,receiptFile);
  console.log('Aperçu vérifié',host,asset,from,'→',to);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  assert.equal(process.argv[2],'--prepare','Expected --prepare and a production deploy ID');
  await prepare(process.argv[3] ?? process.env.FLEXWEB_CONTACT_DRAFT_BASE);
}
