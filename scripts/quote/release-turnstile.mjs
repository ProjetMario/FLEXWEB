// Named base protects concurrent updates. All provider calls use the project’s
// existing authenticated deployment tools. Never log any environment values.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {setTimeout as sleep} from 'node:timers/promises';
import {filesOf,rawFile,netJSON,request} from '../../acquisition-mobile/catalogue/netlify.mjs';
import {digestOf,assertFunctions} from '../../acquisition-mobile/scripts/deploys.mjs';
import {site,sha,filePath} from '../../acquisition-mobile/scripts/baseline.mjs';
import {prepareAutomation} from '../../acquisition-mobile/redesign/contact/automation.mjs';
import {readSite,deployDelta,checkReceiver,edgeFolder,sha256,project} from '../../acquisition-mobile/redesign/contact/delta.mjs';
import {buildArchivedQuoteProtection} from './turnstile-archive.mjs';

const [mode,baseId,resumeId]=process.argv.slice(2);
if(resumeId){assert.equal(mode,'--publish');assert.match(resumeId,/^[a-f0-9]{24}$/);}
assert.ok(['--prepare','--publish'].includes(mode));
assert.match(baseId,/^[0-9a-f]{24}$/);
const base=await netJSON('/deploys/'+baseId);
assert.equal(base.site_id,site); assert.ok(base.state==='ready' && base.context==='production' && base.edge_functions_present);
const dir=new URL('../../acquisition-mobile/.release/quote-turnstile/',import.meta.url);
await mkdir(dir,{recursive:true});
const receiptPath=new URL(base.id+'.json',dir), zipPath=new URL(base.id+'.zip',dir);
const previous=mode==='--prepare'?null:JSON.parse(await readFile(receiptPath,'utf8'));
const get=()=>readSite().then(s=>s.published_deploy), post=async p=>{await (await request(p,{method:'POST'})).arrayBuffer();};
async function promote(from,to){
  assert.equal((await get()).id,from);
  try { await post(project+'/deploys/'+to+'/restore'); }
  catch(e) {
    if(!/HTTP (?:403|409|422).*?(?:locked|auto.?publish)/i.test(e.message))throw e;
    // Unlocking may publish the latest production deploy. Only do it when the
    // approved new candidate is also the newest production deploy, with none building.
    const recent=await netJSON(project+'/deploys?per_page=100');
    const prod=recent.filter(d=>d.context==='production');
    assert.equal(prod[0]?.id,to,'Another production candidate is pending');
    assert.ok(!prod.some(d=>!['ready','error','rejected','canceled','skipped'].includes(d.state)),'A production build is pending');
    assert.equal((await get()).id,from);await post('/deploys/'+from+'/unlock');
    try{
      const latest=await get();assert.ok([from,to].includes(latest.id),'Autre déploiement actif');
      if(latest.id===from)await post(project+'/deploys/'+to+'/restore');
    } finally {const live=await get(); if([from,to].includes(live.id)&&!live.locked)await post('/deploys/'+live.id+'/lock');}
  }
  for(let i=0;i<30 && (await get()).id!==to;i++)await sleep(1000);
  assert.equal((await get()).id,to);
  if(!(await get()).locked) await post('/deploys/'+to+'/lock');
}
async function checkProductionSecretMetadata() {
  const account=(await readSite()).account_id;
  assert.match(account,/^[a-zA-Z0-9_-]+$/);
  let metadata;
  try {
    metadata=await netJSON('/accounts/'+account+'/env/TURNSTILE_SECRET_KEY?site_id='+site);
  } catch {throw new Error('Métadonnées de TURNSTILE_SECRET_KEY indisponibles pour ce site');}
  // The UI creates empty rows for unconfigured contexts. The API masks the
  // production secret. Inspect presence only; never log or retrieve the key.
  const configured = metadata.values?.filter(row => row.value != null && row.value !== "");
  assert.ok(metadata.key==='TURNSTILE_SECRET_KEY' && metadata.is_secret===true &&
    metadata.scopes?.length===1 && metadata.scopes[0]==='functions' &&
    configured?.length===1 && configured[0].context==='production',
    'La clé secrète doit être réservée aux fonctions de production');
}
const writeReceipt=async r=>{const tmp=new URL(receiptPath.href+'.tmp');await writeFile(tmp,JSON.stringify(r,null,2)+'\n');await rename(tmp,receiptPath);};
const live=await get();assert.equal(live.id,base.id);assert.ok(live.locked);
const key=execFileSync('netlify',['env:get','PUBLIC_TURNSTILE_SITE_KEY','--site',site,'--context','production'],{encoding:'utf8'}).trim();
assert.match(key,/^0x[A-Za-z0-9_-]{18,98}$/,'Clé publique de production manquante ou inattendue');
const source=await filesOf(base.id);
const read=async p=>{const bytes=await rawFile(base.id,p);assert.equal(sha(bytes),source[p],p);return bytes;};
const blobs=await buildArchivedQuoteProtection(async p=>(await read(filePath(p).toLowerCase())).toString('utf8'),key);
const output={...source}, bytes=new Map(), changes={};
for(const [p,value] of blobs){
  const name=filePath(p).toLowerCase();
  if(p.endsWith('/'))assert.ok(['/demarrer/','/demarrer/application/'].includes(p)&&source[name]);
  else assert.ok(/^\/_astro\/(StartProject|StartApplication|QuoteApi|QuoteCheck)\.[0-9a-f]{16}\.js$/.test(p)&&!source[name],p);
  bytes.set(name,Buffer.from(value));output[name]=sha(bytes.get(name));
  changes[name]={from:source[name]??null,to:output[name]};
}
assert.equal(bytes.size,6);
const manifest=JSON.parse(await read(edgeFolder+'manifest.json'));
assert.equal(manifest.bundles.length,1);const [{format,asset}]=manifest.bundles;assert.equal(format,'eszip2');assert.match(asset,/^[a-f0-9]{64}\.eszip$/);
const edge=asset.slice(0,-6),edgeAsset=edgeFolder+asset,edgeBytes=await read(edgeAsset);
assert.equal(sha256(edgeBytes),edge);
const automation=await prepareAutomation(base);
const receipt={site,base:base.id,before:digestOf(source),after:digestOf(output),edge,changes,automationDigest:automation.digest};
if(mode==='--publish'){
  assert.deepEqual({...previous,preview:undefined,candidate:undefined}, {...receipt,preview:undefined,candidate:undefined});
  const saved=await readFile(zipPath);assert.equal(sha256(saved),automation.digest);
}
const titlePrefix='Protection Turnstile devis '+automation.digest.slice(0,12)+' — ';
async function check(d,context,full=true) {
  assert.ok(d.site_id===site&&d.context===context&&d.state==='ready'&&d.title===titlePrefix+receipt.after);
  assertFunctions(automation.expectedDeploy,d);
  if(full)assert.equal(digestOf(await filesOf(d.id)),receipt.after);
  const served='https://'+d.id+'--flex-webb.netlify.app';
  for(const [p,v] of blobs){
    const stored=await rawFile(d.id,filePath(p).toLowerCase());assert.equal(sha(stored),sha(Buffer.from(v)),p);
    const r=await fetch(served+p,{redirect:'error'});assert.equal(r.status,200,p);
    if(p.endsWith('/')){assert.ok((await r.text()).includes(v.match(/component-url="\/_astro\/Start(?:Application|Project)\.[0-9a-f]+\.js"/)[0]));}
    else assert.equal(sha(Buffer.from(await r.arrayBuffer())),sha(stored),p);
  }
  assert.equal(sha256(await rawFile(d.id,edgeAsset)),edge);
  const probe=await fetch(served+'/api/automation/intake',{redirect:'error'});assert.equal(probe.status,503);
  await checkReceiver();
}
const create=async draft=>{
  if(resumeId){
    const c=await netJSON('/deploys/'+resumeId);
    assert.ok(!draft && c.context==='production' && c.site_id===site && c.title===titlePrefix+receipt.after && c.branch==='main');
    if(c.state==='ready'){await checkReceiver();return c;}
  }
  const clockArchive=async hash=>{
    const clock=base.available_functions.find(f=>f.n==='automation-clock');assert.equal(hash,clock.d);
    const bytes=await readFile(new URL('automation-clock.zip',dir)).catch(()=>{throw Error('Archive binaire originale automation-clock.zip manquante pour '+hash);});
    assert.equal(sha256(bytes),clock.d);
    const query=new URLSearchParams({runtime:clock.r,invocation_mode:clock.im});
    return {bytes,uploadPath:'/functions/automation-clock?'+query};
  };
  const d=await deployDelta({base,files:output,receipt,draft,baseHasEdge:true,automation,resumeId,clockArchive,titlePrefix,getBytes:async p=>p===edgeAsset?edgeBytes:bytes.get(p)});
  return d;
};
if(mode==='--prepare'){
  const recent=await netJSON(project+'/deploys?per_page=50');
  const reuse=recent.find(d=>d.state==='ready'&&d.context==='deploy-preview'&&d.title===titlePrefix+receipt.after);
  const d=reuse?await netJSON('/deploys/'+reuse.id):await create(true);
  await check(d,'deploy-preview');assert.equal((await get()).id,base.id);
  await writeFile(zipPath,automation.bytes,{mode:0o600});
  await writeReceipt({...receipt,preview:d.id});
  console.log('Aperçu vérifié',d.id,'base verrouillée',base.id,'fichiers du catalogue',Object.keys(output).length);
} else {
  assert.equal(mode,'--publish');
  const draft=await netJSON('/deploys/'+previous.preview);await check(draft,'deploy-preview');
  assert.equal((await get()).id,base.id);assert.ok((await get()).locked);
  await checkProductionSecretMetadata();
  const d=await create(false);
  await writeReceipt({...previous,candidate:d.id});
  await check(d,'production');
  const current=await get();assert.ok([base.id,d.id].includes(current.id));
  if(current.id===base.id)await promote(base.id,d.id);
  else if(!current.locked)await post('/deploys/'+d.id+'/lock');
  try {
    assert.equal((await get()).id,d.id);
    // Empty JSON is never a valid CRM request even if the anti-bot guard fails.
    const response=await fetch('https://flex-web.fr/api/automation/intake',{method:'POST',redirect:'error',headers:{origin:'https://flex-web.fr','content-type':'application/json'},body:'{}'});
    assert.equal(response.status,403);assert.equal((await response.json()).error,'Vérification anti-robot requise.');
    for(const path of ['/demarrer/','/demarrer/application/']){
      const res=await fetch('https://flex-web.fr'+path,{redirect:'error'});assert.equal(res.status,200);
      const html=await res.text();assert.ok(html.includes(blobs.get(path).match(/component-url="\/_astro\/Start(?:Application|Project)\.[0-9a-f]+\.js"/)[0]));
    }
    await checkReceiver();assert.ok((await get()).locked);
  } catch(e){console.error('Vérification postpublication en échec. Aucun retour arrière effectué.',d.id);throw e;}
  console.log('Production vérifiée',d.id);
}
