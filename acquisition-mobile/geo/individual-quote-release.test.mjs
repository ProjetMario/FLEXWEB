import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sha, site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {edgeFolder, sha256} from '../redesign/contact/delta.mjs';
import {offerPublicationEdge} from '../assistant-offre/release.mjs';
import {individualQuoteDictionaryPath as dict} from './individual-quote-reading.mjs';
import {applyIndividualQuoteDelta} from './individual-quote-release.mjs';

const manifest = edgeFolder+'manifest.json';
const old = sha256(Buffer.from('active edge')), edge = sha256(Buffer.from('reviewed edge'));
const bundle = hash => edgeFolder+hash+'.eszip';
const source = {[bundle(old)]:sha('old bundle'), [manifest]:sha('manifest'), [dict]:sha('dictionary'),
  '/index.html':sha('protected homepage'), '/sitemap.xml':sha('sitemap')};
const expected = {...source,[manifest]:sha('new manifest'),[bundle(edge)]:sha('new bundle'),[dict]:sha('new dictionary')};
const changes = Object.fromEntries([manifest,bundle(edge),dict].map(p=>[p,{from:source[p]??null,to:expected[p]}]));
const receipt = {site,base:'a'.repeat(24),sources:sha256(Buffer.from('sources')),previousEdge:old,edge,
  before:digestOf(source),after:digestOf(expected),changes};

test('seuls le dictionnaire, le nouveau bundle et son manifeste peuvent changer',()=>{
  assert.deepEqual(applyIndividualQuoteDelta(source,receipt),expected);
  for (const p of ['/index.html','/sitemap.xml',bundle(old),'/nouveau/index.html']) {
    const changed = {...expected,[p]:sha('unrelated')};
    const extra = {...changes,[p]:{from:source[p]??null,to:changed[p]}};
    assert.throws(()=>applyIndividualQuoteDelta(source,{...receipt,after:digestOf(changed),changes:extra}));
  }
  const { [dict]: omitted, ...incomplete } = changes;
  assert.throws(()=>applyIndividualQuoteDelta(source,{...receipt,changes:incomplete}));
});

test('un déploiement concurrent qui a modifié le dictionnaire ne peut pas être écrasé',()=>{
  const concurrent = {...source,[dict]:sha('updated translations')};
  assert.throws(()=>applyIndividualQuoteDelta(concurrent, receipt));
  assert.throws(()=>applyIndividualQuoteDelta(concurrent, {...receipt,before:digestOf(concurrent)}));
});

test('la suite des publications conserve la couche active et tous les gestionnaires précédents',()=>{
  const rule = (path, method) => ({function:'offer-intake-brief',path,pattern:'^'+path+'/?$',methods:[method],excluded_patterns:[]});
  const rules = [rule('/api/automation/intake','POST'),rule('/demarrer/','GET'),rule('/demarrer/application/','GET'),
    {function:'public-contact',path:'/*'},{function:'language-country',path:'/api/langue/'}];
  const manifestFor = hash => ({bundles:[{asset:hash+'.eszip',format:'eszip2'}],routes:rules});
  const baseEdge = 'b'.repeat(64), compiled = {edge:baseEdge,manifest:manifestFor(baseEdge)};
  const local = {site,edge:old,previousEdge:baseEdge};
  const active = manifestFor(edge);
  assert.equal(offerPublicationEdge(active, compiled, {},local,receipt),edge);
  assert.equal(offerPublicationEdge(manifestFor(old),compiled,{},local,receipt),old);
  assert.throws(()=>offerPublicationEdge(active,compiled,{},local,{...receipt,previousEdge:baseEdge}));
  assert.throws(()=>offerPublicationEdge(active,compiled,{},local));
});
