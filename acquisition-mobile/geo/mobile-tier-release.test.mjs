import assert from 'node:assert/strict';
import test from 'node:test';
import {digestOf} from '../scripts/deploys.mjs';
import {applyMobileTierDelta} from './mobile-tier-release.mjs';

function fixture() {
  const edge = 'f'.repeat(64), bundleSha256 = 'e'.repeat(64);
  const old = 'a'.repeat(40), next = 'b'.repeat(40);
  const preserved = ['/index.html','/netlify.toml','/sitemap.xml','/sitemaps/principal-1.xml','/sitemaps/english-1.xml','/contact/index.html',
    '/_astro/startapplication.3b1263e64352c7dc.js','/.netlify/internal/edge-functions/manifest.json','/.netlify/internal/edge-functions/'+edge+'.eszip'];
  const html = ['/creation-application-mobile/index.html','/en/applications/index.html','/pricing/index.html','/en/pricing/index.html','/demarrer/application/index.html'];
  const localised = '/language-assets/data/fr-en/page-8165419bdf39dade.json';
  const source = Object.fromEntries([...preserved,...html,localised].map(path=>[path,old]));
  const bundle = '/_astro/startapplication.'+bundleSha256.slice(0,16)+'.js';
  const changes = Object.fromEntries([...html,localised].map(path=>[path,{from:old,to:next}]));
  changes[bundle] = {from:null,to:next};
  const output = {...source,...Object.fromEntries(Object.entries(changes).map(([path,{to}])=>[path,to]))};
  return {source,output,bundle,receipt:{site:'5f0ec4e5-fe16-4ef3-8380-9b8aff26edbb',base:'6b0d95e26823ca32d0b6ea72',before:digestOf(source),after:digestOf(output),edge,bundleSha256,changes}};
}

test('preserves every existing path and previous component, adds only the fingerprinted component', () => {
  const {source,receipt,output} = fixture();
  assert.deepEqual(applyMobileTierDelta(source,receipt),output);
  assert.equal(Object.keys(output).length,Object.keys(source).length + 1);
  assert.notEqual(output['/demarrer/application/index.html'],source['/demarrer/application/index.html']);
});
for (const [name,alter] of [
  ['unrelated page', ({receipt})=>{receipt.changes['/contact/index.html']={from:'a'.repeat(40),to:'b'.repeat(40)};}],
  ['unreviewed sitemap', ({receipt})=>{receipt.changes['/sitemap.xml']={from:'a'.repeat(40),to:'b'.repeat(40)};}],
  ['missing planned page', ({receipt})=>{delete receipt.changes['/en/pricing/index.html'];}],
  ['missing English translation', ({receipt})=>{delete receipt.changes['/language-assets/data/fr-en/page-8165419bdf39dade.json'];}],
  ['bad old hash', ({receipt})=>{receipt.changes['/pricing/index.html'].from='f'.repeat(40);}],
  ['existing component overwritten', ({source,bundle,receipt})=>{source[bundle]='0'.repeat(40);receipt.before=digestOf(source);}],
  ['wrong component name', ({receipt})=>{receipt.bundleSha256='a'.repeat(64);}],
  ['different production', ({receipt})=>{receipt.base='0'.repeat(24);}],
  ['incomplete output inventory', ({receipt})=>{receipt.after='0'.repeat(40);}],
]) {
  test('rejects '+name, () => {
    const data=fixture();
    alter(data);
    assert.throws(()=>applyMobileTierDelta(data.source,data.receipt));
  });
}
