import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {applyAssistantDelta, assertAssistantEdgeRoutes} from './release.mjs';
import {assistantRoutes} from './ui.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {sha,site} from '../scripts/baseline.mjs';

const old = '0'.repeat(40), next='1'.repeat(40), beforeEdge='a'.repeat(64), afterEdge='b'.repeat(64);
const folder='/.netlify/internal/edge-functions/', key='/indexnow-flexweb-20261001.txt';
const pages=assistantRoutes.map(path=>path+'index.html');
const clientSha256='c'.repeat(64), clientAsset='/assistant-offre/guide-'+clientSha256.slice(0,20)+'.mjs';
const keyHash=sha(readFileSync(new URL('../../public'+key,import.meta.url)));
function fixture(initial=true) {
  const source = Object.fromEntries(['/netlify.toml','/contact/index.html','/unrelated/index.html','/sitemap.xml',
    folder+'manifest.json',folder+beforeEdge+'.eszip',...pages].map(p=>[p,old]));
  const changes=Object.fromEntries((initial?pages:[pages[0]]).map(p=>[p,{from:old,to:next}]));
  if(initial) {
    for(const [p,to] of [[key,keyHash],[clientAsset,next],[folder+afterEdge+'.eszip',next]]) changes[p]={from:null,to};
    changes[folder+'manifest.json']={from:old,to:next};
  } else {source[key]=keyHash; source[clientAsset]=next;}
  const output={...source,...Object.fromEntries(Object.entries(changes).map(([p,c])=>[p,c.to]))};
  const receipt={site,base:'5'.repeat(24),previousEdge:beforeEdge,edge:initial?afterEdge:beforeEdge,
    before:digestOf(source),after:digestOf(output),routes:initial?assistantRoutes:[assistantRoutes[0]],clientAsset,clientSha256,changes};
  return {source,receipt,output};
}
test('publishes only six canonical pages, a dedicated asset, a verification key and the additional edge bundle',()=>{
  const {source,receipt,output}=fixture(); assert.deepEqual(applyAssistantDelta(source,receipt),output);
  assert.equal(Object.keys(output).length,Object.keys(source).length+3);
});
test('accepts a later single-page edit while preserving the script, edge, sitemap and key',()=>{
  const {source,receipt,output}=fixture(false); receipt.singlePage=assistantRoutes[0];
  assert.deepEqual(applyAssistantDelta(source,receipt),output);
  assert.equal(Object.keys(receipt.changes).length,1);
  receipt.singlePage=assistantRoutes[1]; assert.throws(()=>applyAssistantDelta(source,receipt));
});
for (const [label,tamper] of [
  ['unrelated page',r=>r.changes['/unrelated/index.html']={from:old,to:next}],
  ['main sitemap',r=>r.changes['/sitemap.xml']={from:old,to:next}],
  ['public key replaced with arbitrary content',r=>r.changes[key].to=old],
  ['unexpected JS path',r=>{r.clientAsset='/_astro/other.mjs';}],
  ['wrong source hash',r=>{r.changes[pages[0]].from=next;}],
  ['unstaged page',r=>{delete r.changes[pages[0]];}],
  ['wrong final inventory',r=>{r.after=old;}],
]) test('rejects '+label,()=>{const {source,receipt}=fixture();tamper(receipt);assert.throws(()=>applyAssistantDelta(source,receipt));});

test('only two specific quote GETs and the intake POST precede the existing Edge rules',()=>{
  const oldRoutes=[{function:'public-contact',path:'/*',excluded_patterns:['/images/*']},{function:'language-country',path:'/api/langue/'}];
  const extra=(path,method)=>({function:'offer-intake-brief',path,pattern:'^'+path+'/?$',methods:[method],excluded_patterns:[]});
  const [post,siteGet,appGet]=[extra('/api/automation/intake','POST'),extra('/demarrer/','GET'),extra('/demarrer/application/','GET')];
  const base={bundles:[{}],post_cache_routes:[],function_config:{},routes:oldRoutes};
  const target={...base,routes:[post,siteGet,appGet,...oldRoutes]};
  assert.doesNotThrow(()=>assertAssistantEdgeRoutes(base,target));
  assert.doesNotThrow(()=>assertAssistantEdgeRoutes(target,target));
  for(const invalid of [
    {...target,routes:[{...post,methods:['GET','POST']},siteGet,appGet,...oldRoutes]},
    {...target,routes:[post,siteGet,{...appGet,pattern:'^/demarrer/.*$'},...oldRoutes]},
    {...target,routes:[post,siteGet,...oldRoutes]},
    {...target,routes:[post,siteGet,appGet,{...oldRoutes[0],excluded_patterns:[]},oldRoutes[1]]},
    {...target,post_cache_routes:[post]},
  ]) assert.throws(()=>assertAssistantEdgeRoutes(base,invalid));
});
