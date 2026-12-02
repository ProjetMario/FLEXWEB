import assert from 'node:assert/strict';
import {cp, mkdir, mkdtemp, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {filesOf, netJSON, rawFile} from '../catalogue/netlify.mjs';
import {filePath, sha, site} from '../scripts/baseline.mjs';
import {assertFunctions, digestOf} from '../scripts/deploys.mjs';
import {buildEdge, publicPageRules} from '../redesign/contact/bundle.mjs';
import {checkReceiver, deployDelta, edgeFolder, project, readSite, sha256} from '../redesign/contact/delta.mjs';
import {assistantRoutes, ASSET_PATH, assetBytes, applyOfferAssistant} from './ui.mjs';
import {offerSitemapPath, updateOfferSitemaps} from './sitemap.mjs';
import {ORIGIN, pageFingerprint} from '../../scripts/seo/indexnow-submit.mjs';

export const titlePrefix = 'Assistant de devis sur les offres — ';
export const receiptFile = new URL('./preview.json',import.meta.url);
const root = fileURLToPath(new URL('../../',import.meta.url));
const handler = 'offer-intake-brief', intake = '/api/automation/intake';
const key = '/indexnow-flexweb-20261001.txt';
const keyBytes = readFileSync(join(root,'public',key));
const manifestPath = edgeFolder+'manifest.json';
const sitemapIndex = '/sitemap.xml';
const frenchCalendar = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric', month:'2-digit',day:'2-digit'});
const oldSources = ['acquisition-mobile/redesign/contact/edge/public-contact.js','acquisition-mobile/redesign/contact/edge/language-country.js',
  'acquisition-mobile/language/markup.mjs','acquisition-mobile/language/policy.mjs','scripts/contact/public-contact.mjs'];
const historic = JSON.parse(readFileSync(new URL('../language/preview.json',import.meta.url))).edge;
const rules = [
  {...publicPageRules[0],excludedPath:[...publicPageRules[0].excludedPath,'/language-assets/*','/api/langue/']},
  {function:'language-country',path:'/api/langue/'},
];
const quotePages = new Map([['/demarrer/','site'],['/demarrer/application/','application']]);
const newRules = [
  {function:handler,path:intake,method:'POST'},
  ...[...quotePages.keys()].map(path => ({function:handler,path,method:'GET'})),
];
const hash = /^[a-f0-9]{40}$/;
const eszipPath = digest => edgeFolder+digest+'.eszip';
function bundleHash(manifest) {
  assert.equal(manifest.bundles.length,1);
  const {asset,format} = manifest.bundles[0];
  assert.equal(format,'eszip2');
  assert.match(asset,/^[a-f0-9]{64}\.eszip$/);
  return asset.slice(0,-6);
}

export function assertAssistantEdgeRoutes(before, after) {
  const {bundles:oldBundles,routes:oldRoutes,...oldConfig} = before;
  const {bundles:newBundles,routes:newRoutes,...newConfig} = after;
  assert.equal(oldBundles.length,1);
  assert.equal(newBundles.length,1);
  assert.deepEqual(newConfig,oldConfig,'Runtime config, post-cache routes and layers must be preserved');
  const strip = entries => entries.filter(r=>r.function!==handler);
  assert.deepEqual(strip(newRoutes),strip(oldRoutes),'Other public and private routing must be identical');
  assert.deepEqual(strip(oldRoutes).map(r=>r.function),['public-contact','language-country']);
  const existing = oldRoutes.filter(r=>r.function===handler);
  const expected = newRules.map(rule => ({
    function:handler, path:rule.path, pattern:'^'+rule.path+'/?$', methods:[rule.method], excluded_patterns:[],
  }));
  assert.deepEqual(newRoutes,[...expected,...strip(oldRoutes)],'Only the two quote GETs and the intake POST may enter the assistant handler');
  if (existing.length) assert.deepEqual(oldRoutes,newRoutes,'An active assistant must retain exactly the same scope');
}

export async function buildAssistantEdge() {
  const tmp = await mkdtemp(join(tmpdir(),'flexweb-assistant-edge-'));
  try {
    // Compile only the original source graph at the same relative paths. This
    // reproduces the exact bytes approved for the two existing Edge handlers.
    const baseline = join(tmp,'base');
    for (const path of oldSources) {
      await mkdir(dirname(join(baseline,path)),{recursive:true});
      await cp(join(root,path),join(baseline,path));
    }
    const originalOutput = join(tmp,'old-bundle');
    const original = await buildEdge(rules,{sourceDirectory:join(baseline,'acquisition-mobile/redesign/contact/edge'),outputDirectory:originalOutput});
    assert.equal(bundleHash(original),historic,'Existing Edge handlers no longer reproduce the deployed code');
    const previousBytes = await readFile(join(originalOutput,historic+'.eszip'));
    assert.equal(sha256(previousBytes),historic);
    const output = join(tmp,'new-bundle');
    const next = await buildEdge([...newRules,...rules],{outputDirectory:output});
    assertAssistantEdgeRoutes(original,next);
    const edge = bundleHash(next);
    const bytes = await readFile(join(output,edge+'.eszip'));
    assert.equal(sha256(bytes),edge);
    return {edge,bytes,original,previousBytes,manifest:next,manifestBytes:await readFile(join(output,'manifest.json'))};
  } finally {
    await rm(tmp,{recursive:true,force:true});
  }
}

function editorialScope(receipt) {
  if (receipt.routes.length !== 1) {
    assert.equal(receipt.singlePage,undefined);
    assert.equal(receipt.sitemapDate,undefined);
    return;
  }
  const route = receipt.routes[0];
  assert.equal(receipt.singlePage,route,'A one-page patch requires editorial verification');
  assert.match(receipt.sitemapDate,/^\d{4}-\d{2}-\d{2}$/);
  assert.equal(new Date(receipt.sitemapDate+'T00:00:00Z').toISOString().slice(0,10),receipt.sitemapDate);
  assert.ok(receipt.sitemapDate<=frenchCalendar.format(new Date()),'Future editorial date');
  const page = filePath(route);
  const child = offerSitemapPath(route);
  assert.equal(receipt.edge,receipt.previousEdge,'A one-page edit must preserve all handlers');
  assert.ok(receipt.changes[page], 'The content must change before its sitemap date');
  const allowed = new Set([page,child,sitemapIndex]);
  for (const path of Object.keys(receipt.changes)) assert.ok(allowed.has(path),'Unexpected editorial file: '+path);
  return {page,child,allowed};
}

function assertEditorialChange(route,before,after) {
  const url = ORIGIN+route;
  assert.notEqual(pageFingerprint(Buffer.from(before).toString(),url),pageFingerprint(Buffer.from(after).toString(),url),
    'The rendered offer must contain a material change to update its sitemap');
}

async function editorialXML(route,date,readBase) {
  const child = offerSitemapPath(route);
  const [childBase,indexBase] = (await Promise.all([readBase(child),readBase(sitemapIndex)])).map(value=>Buffer.from(value));
  const next = updateOfferSitemaps({route,date,childXML:childBase.toString(),indexXML:indexBase.toString()});
  return [
    {path:child,before:childBase,after:Buffer.from(next.childXML)},
    {path:sitemapIndex,before:indexBase,after:Buffer.from(next.indexXML)},
  ];
}

export async function verifyEditorialSitemaps({receipt,readBase,readPreview}) {
  const scope = editorialScope(receipt);
  if (!scope) return;
  const {singlePage:route,sitemapDate:date,changes} = receipt;
  const [before,after,xml] = await Promise.all([
    readBase(scope.page),readPreview(scope.page),editorialXML(route,date,readBase),
  ]);
  assert.deepEqual(changes[scope.page],{from:sha(before),to:sha(after)},'Editorial HTML differs from its receipt');
  assertEditorialChange(route,before,after);
  for (const entry of xml) {
    const expected = entry.before.equals(entry.after) ? undefined : {from:sha(entry.before),to:sha(entry.after)};
    assert.deepEqual(changes[entry.path],expected,'Unexpected XML delta: '+entry.path);
    assert.ok(Buffer.from(await readPreview(entry.path)).equals(entry.after),'Unexpected XML bytes: '+entry.path);
  }
}

export function applyAssistantDelta(source,receipt) {
  assert.equal(receipt.site,site);
  assert.match(receipt.base,/^[a-f0-9]{24}$/);
  assert.equal(digestOf(source),receipt.before,'Incorrect base manifest');
  assert.match(receipt.edge,/^[a-f0-9]{64}$/);
  assert.match(receipt.previousEdge,/^[a-f0-9]{64}$/);
  assert.ok(source[eszipPath(receipt.previousEdge)] && source[manifestPath] && source['/netlify.toml']);
  const asset = receipt.clientAsset;
  assert.match(receipt.clientSha256,/^[a-f0-9]{64}$/);
  assert.equal(asset,'/assistant-offre/guide-'+receipt.clientSha256.slice(0,20)+'.mjs');
  assert.ok(Array.isArray(receipt.routes) && receipt.routes.length>0,'At least one offer page must be changed');
  assert.deepEqual([...new Set(receipt.routes)],receipt.routes);
  if (receipt.previousEdge===historic) assert.deepEqual(new Set(receipt.routes),new Set(assistantRoutes),'The initial release must install all six offer pages');
  for (const route of receipt.routes) assert.ok(assistantRoutes.includes(route),route);
  const pages = receipt.routes.map(filePath);
  const editorial = editorialScope(receipt);
  if (editorial) assert.ok(source[editorial.child] && source[sitemapIndex],'Missing existing sitemap');
  const allowed = editorial?.allowed ?? new Set([...pages,key,asset]);
  if (receipt.edge!==receipt.previousEdge) {
    allowed.add(manifestPath); allowed.add(eszipPath(receipt.edge));
    assert.ok(receipt.changes[manifestPath]);
    assert.ok(receipt.changes[eszipPath(receipt.edge)] || source[eszipPath(receipt.edge)]);
  }
  for (const p of pages) assert.ok(receipt.changes[p],'Missing requested page '+p);
  const files = {...source};
  for (const [path,{from,to}] of Object.entries(receipt.changes)) {
    assert.ok(allowed.has(path),path);
    assert.equal(source[path]??null,from,path);
    assert.match(to,hash); assert.notEqual(to,from,path);
    if (editorial || pages.includes(path) || path===manifestPath) assert.match(from,hash);
    else assert.equal(from,null,'Content-addressed assets and the public verification key are added only: '+path);
    files[path]=to;
  }
  assert.equal(files[key],sha(keyBytes));
  assert.ok(files[asset] && files[eszipPath(receipt.edge)]);
  assert.ok(Object.keys(receipt.changes).length>0,'No diff to publish');
  assert.equal(digestOf(files),receipt.after,'Final manifest mismatch');
  return files;
}

// Offer edits can reuse a later reviewed wrapper as long as it contains the same
// assistant implementation and every method-specific route is preserved.
export function offerPublicationEdge(live, compiled, approvedAssistant, approvedLocal, approvedIndividual) {
  const active = bundleHash(live);
  assertAssistantEdgeRoutes(live, compiled.manifest);
  if (approvedIndividual && active === approvedIndividual.edge) {
    assert.equal(approvedIndividual.site, site);
    assert.equal(approvedIndividual.previousEdge, approvedLocal.edge, 'Individual enquiries must retain the English enquiry handler');
  }
  if (active === approvedLocal.edge || active === approvedIndividual?.edge) {
    assert.equal(approvedLocal.site, site);
    assert.equal(approvedLocal.previousEdge, compiled.edge, 'The assistant must be updated together with the local enquiry handler');
    const bundles = compiled.manifest.bundles.map(bundle => ({...bundle, asset:active + '.eszip'}));
    assert.deepEqual(live, {...compiled.manifest, bundles}, 'Unexpected configuration on the local enquiry handler');
    return active;
  }
  if (active !== historic && active !== compiled.edge) {
    assert.equal(active, approvedAssistant.edge, 'An unreviewed intake handler is currently active');
  }
  return compiled.edge;
}

async function compose(base,source,requested) {
  const blobs = new Map();
  const read = async path => {
    const bytes=await rawFile(base.id,path);
    assert.equal(sha(bytes),source[path],path);
    return bytes;
  };
  const live = JSON.parse(await read(manifestPath));
  const previousEdge = bundleHash(live);
  assert.equal(sha256(await read(eszipPath(previousEdge))),previousEdge);
  const built = await buildAssistantEdge();
  assert.deepEqual(await read(eszipPath(historic)),built.previousBytes,'Existing source graph differs from its deployed artifact');
  const approved = JSON.parse(await readFile(receiptFile));
  const localEnquiries = JSON.parse(await readFile(new URL('../geo/english-local-enquiries-preview.json',import.meta.url)));
  const individualReceipt = await readFile(new URL('../geo/individual-quote-preview.json', import.meta.url), 'utf8')
    .catch(error => { if (error.code === 'ENOENT') return null; throw error; });
  const individual = individualReceipt && JSON.parse(individualReceipt);
  const targetEdge = offerPublicationEdge(live,built,approved,localEnquiries,individual);
  if (previousEdge===historic) assert.deepEqual(new Set(requested),new Set(assistantRoutes),'Initial assistant must be available on all offer pages');
  const stage=(path,bytes) => {
    if (sha(bytes)===source[path]) return false;
    blobs.set(path,bytes);
    return true;
  };
  const routes = [];
  const originals = new Map();
  for(const route of requested) {
    const path=filePath(route), original=(await read(path)).toString();
    const next=applyOfferAssistant(original,route);
    assert.equal(applyOfferAssistant(next,route),next,route+' is not idempotent');
    if (stage(path,Buffer.from(next))) {
      routes.push(route);
      originals.set(path,original);
    }
  }
  assert.ok(routes.length,'Aucun contenu modifié sur les offres sélectionnées. Aucun aperçu à publier.');
  if (previousEdge===historic) assert.equal(routes.length,assistantRoutes.length);
  const singlePage = routes.length===1 ? routes[0] : undefined;
  let sitemapDate;
  if (singlePage) {
    const path = filePath(singlePage);
    assertEditorialChange(singlePage,originals.get(path),blobs.get(path));
    sitemapDate = frenchCalendar.format(new Date());
    for (const entry of await editorialXML(singlePage,sitemapDate,read)) stage(entry.path,entry.after);
  }
  stage(ASSET_PATH,assetBytes);
  stage(key,keyBytes);
  if (targetEdge!==previousEdge) {
    stage(eszipPath(built.edge),built.bytes);
    stage(manifestPath,built.manifestBytes);
  }
  const changes = Object.fromEntries([...blobs].map(([p,b])=>[p,{from:source[p]??null,to:sha(b)}]));
  const output={...source,...Object.fromEntries(Object.entries(changes).map(([p,c])=>[p,c.to]))};
  const receipt={site,base:base.id,routes,before:digestOf(source),after:digestOf(output),edge:targetEdge,previousEdge,clientAsset:ASSET_PATH,
    clientSha256:sha256(assetBytes),changes};
  if (singlePage) Object.assign(receipt,{singlePage,sitemapDate});
  const files=applyAssistantDelta(source,receipt);
  return {receipt,files,getBytes:async path=>blobs.get(path)??await read(path)};
}

export async function checkAssistantEdgeParity(base,preview) {
  const immutable = id => 'https://'+id+'--flex-webb.netlify.app';
  async function probe(id,path) {
    const response=await fetch(immutable(id)+path,{redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(30000)});
    const relevant=['content-type','x-content-type-options','referrer-policy','x-frame-options','location'];
    return {status:response.status,headers:relevant.map(name=>response.headers.get(name)),body:sha(Buffer.from(await response.arrayBuffer()))};
  }
  // Compare immutable hostnames on both sides, so previews use the same country
  // rules, contact form receiver and automation proxy guard. Never create a lead.
  for (const path of ['/','/contact/','/en/contact/',...quotePages.keys(),'/robots.txt','/api/langue/',intake,'/api/automation/status']) {
    const [old,next]=await Promise.all([probe(base,path),probe(preview,path)]);
    assert.deepEqual(next,old,'Unrelated route changed: '+path);
  }
}

// Verify the navigation handoff with GETs only. Both forms have a no-referrer
// policy, so the explicit navigation context and its lifetime are observable here.
export async function checkAssistantNavigationCookies(host) {
  const cookieName = '__Host-fw-offer-guide';
  const guideId = randomBytes(16).toString('hex');
  async function read(path, cookie) {
    const response = await fetch(new URL(path,host),{
      redirect:'error',cache:'no-store',headers:cookie ? {cookie} : {},signal:AbortSignal.timeout(30000),
    });
    assert.equal(response.status,200,path);
    return {
      body:sha(Buffer.from(await response.arrayBuffer())),
      cache:response.headers.get('cache-control') ?? '',
      cookies:response.headers.getSetCookie().filter(line=>line.startsWith(cookieName+'=')),
    };
  }
  function assertCookie(response,value,maxAge) {
    assert.equal(response.cookies.length,1);
    const [pair,...flags] = response.cookies[0].split(';').map(v=>v.trim());
    assert.equal(pair,cookieName+'='+value);
    const values = new Set(flags.map(v=>v.toLowerCase()));
    for(const flag of ['secure','httponly','samesite=strict','path=/','max-age='+maxAge]) assert.ok(values.has(flag),flag);
    assert.ok(!flags.some(v=>v.toLowerCase().startsWith('domain=')));
    const cache = response.cache.toLowerCase().split(',').map(v=>v.trim());
    assert.ok(cache.includes('private') && cache.includes('no-store'),'Session-changing response must be private and uncacheable');
    return pair;
  }
  for(const [path,service] of quotePages) {
    const direct = await read(path);
    assert.deepEqual(direct.cookies,[],'Direct visitors should not receive an assistant cookie');
    const guided = await read(path+'?fw_guide='+guideId);
    assert.equal(guided.body,direct.body,path+' guided HTML');
    const cookie = assertCookie(guided,service+'.'+guideId,1800);
    const abandoned = await read(path,cookie);
    assert.equal(abandoned.body,direct.body,path+' direct HTML after a guided visit');
    assertCookie(abandoned,'',0);
    const following = await read(path);
    assert.equal(following.body,direct.body);
    assert.deepEqual(following.cookies,[],'No session can be replayed from a shared cache');
  }
}

async function comparablePreview(base,receipt) {
  // Netlify's production-only snippets also run on the immutable production URL.
  // Compare two deploy-preview URLs whose original inventories have been proved equal.
  const candidates=[];
  if(process.env.FLEXWEB_ASSISTANT_BASELINE_PREVIEW) candidates.push(process.env.FLEXWEB_ASSISTANT_BASELINE_PREVIEW);
  for(const name of ['./preview.json','../geo/english-local-enquiries-preview.json','../geo/mobile-tier-preview.json','../language/contact-draft-preview.json','../geo/quote-growth-preview.json']) {
    try {
      const prior=JSON.parse(await readFile(new URL(name,import.meta.url)));
      if(prior.after===receipt.before && prior.preview) candidates.push(prior.preview);
    } catch(e) { if(e.code!=='ENOENT') throw e; }
  }
  const recent=await netJSON(project+'/deploys?per_page=50');
  for(const d of recent) if(d.context==='deploy-preview' && d.state==='ready' && d.title?.endsWith(receipt.before)) candidates.push(d.id);
  for(const id of new Set(candidates)) {
    assert.match(id,/^[a-f0-9]{24}$/);
    const d=await netJSON('/deploys/'+id);
    if(d.site_id===site && d.state==='ready' && d.context==='deploy-preview' && digestOf(await filesOf(id))===receipt.before) return id;
  }
  // A production deployment from another publishing pathway may have no matching preview.
  // In that case construct a control preview from the unchanged complete base manifest.
  const controlReceipt={base:base.id,before:receipt.before,after:receipt.before,changes:{},edge:receipt.previousEdge};
  const control=await deployDelta({base,receipt:controlReceipt,files:await filesOf(base.id),draft:true,baseHasEdge:true,
    titlePrefix:'Témoin en aperçu — ',getBytes:p=>rawFile(base.id,p)});
  assert.equal(digestOf(await filesOf(control.id)),receipt.before,'Control preview must exactly match production');
  return control.id;
}

async function run(mode,id,requested) {
  assert.match(id??'',/^[a-f0-9]{24}$/,'Supply the expected current production deployment ID');
  assert.ok(requested.length && requested.length===new Set(requested).size && requested.every(p=>assistantRoutes.includes(p)));
  const active=(await readSite()).published_deploy;
  assert.equal(active.id,id,'A different production deployment is active');
  assert.ok(active.locked);
  const base=await netJSON('/deploys/'+id);
  assert.equal(base.site_id,site); assert.equal(base.context,'production');
  assert.ok(base.state==='ready' && base.edge_functions_present);
  const {receipt,files,getBytes}=await compose(base,await filesOf(id),requested);
  await checkReceiver();
  console.log('Inventaire complet',Object.keys(files).length,'fichiers ; différentiel',Object.keys(receipt.changes).length,receipt.after);
  if(mode==='--dry-run') return;
  assert.equal((await readSite()).published_deploy.id,id);
  receipt.baselinePreview=await comparablePreview(base,receipt);
  const drafts=await netJSON(project+'/deploys?per_page=50');
  const existing=drafts.find(d=>d.state==='ready' && d.context==='deploy-preview' && d.title===titlePrefix+receipt.after);
  const preview=existing?await netJSON('/deploys/'+existing.id):await deployDelta({base,files,receipt,draft:true,getBytes,baseHasEdge:true,titlePrefix});
  assert.equal(preview.site_id,site);assert.equal(preview.context,'deploy-preview');assert.equal(preview.state,'ready');
  assertFunctions(base,preview);
  const ruled=d=>d.summary.messages.filter(m=>/redirect rules|header rule/i.test(m.title)).map(m=>[m.title,m.type]).sort();
  assert.deepEqual(ruled(base),ruled(preview));
  assert.equal(digestOf(await filesOf(preview.id)),receipt.after,'Preview manifest differs');
  assert.equal(sha256(await rawFile(preview.id,eszipPath(receipt.edge))),receipt.edge);
  receipt.preview=preview.id;
  await verifyEditorialSitemaps({receipt,readBase:path=>rawFile(base.id,path),readPreview:path=>rawFile(preview.id,path)});
  await checkAssistantEdgeParity(receipt.baselinePreview,preview.id);
  const url='https://'+preview.id+'--flex-webb.netlify.app';
  await checkAssistantNavigationCookies(url);
  const {checkAssistantPages}=await import('./check.mjs');
  await checkAssistantPages(url,files,receipt);
  const keyResponse=await fetch(url+key,{redirect:'error',cache:'no-store'});
  assert.equal(keyResponse.status,200,key); assert.deepEqual(Buffer.from(await keyResponse.arrayBuffer()),keyBytes);
  await checkReceiver();
  assert.equal((await readSite()).published_deploy.id,id,'Concurrent publication');
  const temporary=new URL('./preview.'+process.pid+'.tmp',import.meta.url);
  await writeFile(temporary,JSON.stringify(receipt,null,2)+'\n');
  await rename(temporary,receiptFile);
  console.log('Aperçu vérifié',url);
}

if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [mode,id,...flags]=process.argv.slice(2);
  assert.ok(['--dry-run','--prepare'].includes(mode));
  assert.ok(flags.every(f=>f.startsWith('--route=')));
  await run(mode,id,flags.length ? flags.map(f=>f.slice(8)) : assistantRoutes);
}
