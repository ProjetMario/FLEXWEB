import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto,createHash} from 'node:crypto';
import {parse} from 'parse5';
import {assistantRoutes,applyOfferAssistant,ASSET_PATH,assetBytes} from './ui.mjs';
import {choices,copy,recommendation,quotePath,guideQuoteLink,carryBrief} from './assistant.mjs';
import {priceTiers} from '../src/data/pricing.mjs';

const example=route=>'<!doctype html><html><head><link rel="canonical" href="https://flex-web.fr'+route+'"></head><body><main><div data-offer-price-comparison><a href="/contact/">Contact</a></div><p>Existing page</p></main></body></html>';
const attr=(n,k)=>n.attrs?.find(a=>a.name===k)?.value;
const all=(n,p)=>[...(p(n)?[n]:[]),...(n.childNodes??[]).flatMap(x=>all(x,p))];
const checked={service:'site',audience:'business',scope:'integrate'};
const temp=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};};
test('A reversible enhancement of exactly six native offer pages',()=>{
  assert.equal(new Set(assistantRoutes).size,6);
  assert.equal(ASSET_PATH,'/assistant-offre/guide-'+createHash('sha256').update(assetBytes).digest('hex').slice(0,20)+'.mjs');
  for(const route of assistantRoutes) {
    const html=applyOfferAssistant(example(route),route), dom=parse(html),lang=route.startsWith('/en/')?'en':'fr';
    assert.equal(applyOfferAssistant(html,route),html);
    const guide=all(dom,n=>attr(n,'data-offer-assistant')!==undefined);
    assert.equal(guide.length,1);assert.equal(attr(guide[0],'lang'),lang);
    assert.equal(all(guide[0],n=>n.tagName==='fieldset').length,3);
    const inputs=all(guide[0],n=>n.tagName==='input');
    for(const [field,values] of Object.entries(choices))
      assert.deepEqual(inputs.filter(n=>attr(n,'name')===field).map(n=>attr(n,'value')),values);
    assert.ok(inputs.every(n=>attr(n,'type')==='radio'));
    const prices=JSON.parse(attr(guide[0],'data-tiers'));
    for(const [i,k] of ['site','application'].entries())for(const t of priceTiers[i===0?'web':'mobile'])
      assert.deepEqual(prices[k][t.id].price,t.price);
    assert.ok(html.includes(copy[lang].quote));
    assert.ok(html.includes('<a href="/contact/">Contact</a>'));
    assert.equal(all(dom,n=>n.tagName==='script'&&attr(n,'src')===ASSET_PATH).length,1);
    const override={intro:{fr:'Texte révisé en français.',en:'Revised English copy.'}};
    const updated=applyOfferAssistant(html,route,override);
    assert.equal(applyOfferAssistant(updated,route,override),updated);
    assert.ok(updated.includes('<p data-assistant-intro>'+override.intro[lang]+'</p>'));
  }
  for(const route of ['/','/en/','/contact/','/demarrer/','/demarrer/application/']) assert.equal(applyOfferAssistant(example(route),route),example(route));
});
test('The French website comparison links the illustrated first-site budget to its detailed guide in the static page',()=>{
  for(const route of assistantRoutes) {
    const html = applyOfferAssistant(example(route),route);
    const doc = parse(html);
    const blocks = all(doc,n=>attr(n,'data-website-budget-example')!==undefined);
    if(route!=='/creation-site-internet/') {
      assert.equal(blocks.length,0);
      continue;
    }
    const comparison = all(doc,n=>attr(n,'data-offer-price-comparison')!==undefined)[0];
    assert.equal(blocks.length,1);
    assert.equal(blocks[0].parentNode,comparison);
    const heading = all(blocks[0],n=>n.tagName==='h3')[0];
    assert.equal(attr(heading,'id'),attr(blocks[0],'aria-labelledby'));
    assert.ok(heading.childNodes[0].value.includes(priceTiers.web.find(t=>t.id==='essentielle').price.fr));
    assert.deepEqual(all(blocks[0],n=>n.tagName==='a').map(n=>attr(n,'href')),['/creation-site-internet-pas-cher/','/realisations/serrurier73/']);
  }
});
test('Feature scope determines a published tier for both audiences and services',()=>{
  for(const service of choices.service)for(const audience of choices.audience)for(const [i,scope] of choices.scope.entries()){
    const result=recommendation({service,audience,scope});
    assert.equal(result.tier,priceTiers[service==='site'?'web':'mobile'][i].id);
    assert.equal(quotePath(result),service==='site'?'/demarrer/?service=site&offre='+result.tier:'/demarrer/application/?offre='+result.tier);
    assert.ok(copy.fr[service+'-'+scope]); assert.ok(copy.en[service+'-'+scope]);
  }
  assert.equal(recommendation({...checked,scope:'outside'}),null);
  assert.equal(recommendation({...checked,audience:''}),null);
});
test('Only the interactive quote link marks a guide visit, preserving its parameters and anchor',()=>{
  const guideId='d'.repeat(32);
  for(const route of assistantRoutes) {
    const html=applyOfferAssistant(example(route),route);
    assert.ok(!html.includes('fw_guide='),'Static links and no-script fallback must remain unmarked');
  }
  for(const service of choices.service) for(const t of priceTiers[service==='site'?'web':'mobile']) {
    const href=quotePath({service,tier:t.id});
    assert.ok(!href.includes('fw_guide'));
    assert.equal(guideQuoteLink(href),href);
    assert.equal(guideQuoteLink(href,'1'),href);
    assert.equal(guideQuoteLink(href,guideId),href+'&fw_guide='+guideId);
    assert.equal(guideQuoteLink(guideQuoteLink(href,guideId),guideId),guideQuoteLink(href,guideId));
  }
  assert.equal(guideQuoteLink('/demarrer/application/?offre=business&lang=en#project',guideId),'/demarrer/application/?offre=business&lang=en&fw_guide='+guideId+'#project');
  assert.equal(guideQuoteLink('/en/contact/',guideId),'/en/contact/');
});
test('Only the validated brief is added; editing, abandonment, retry and the next project preserve intake semantics',()=>{
  const storage=temp(), key='flexweb-intake-v2',now=1760012345678;
  carryBrief({...checked,scope:'unknown'},'fr',storage,webcrypto,now);
  assert.equal(storage.getItem(key),null);
  const guideId=carryBrief({...checked,email:'discarded@example.invalid'},'en',storage,webcrypto,now);
  const first=JSON.parse(storage.getItem(key));
  assert.match(first.accessToken,/^[a-f0-9]{64}$/);assert.match(first.requestKey,/^[a-f0-9-]{36}$/);
  assert.match(guideId,/^[a-f0-9]{32}$/);
  assert.notEqual(guideId,first.requestKey.replaceAll('-',''));
  assert.ok(!first.accessToken.includes(guideId));
  assert.deepEqual(first.assistantBrief,{version:1,...checked,createdAt:now,guideId});
  assert.deepEqual(JSON.parse(storage.getItem('fw-reading-once')),['/demarrer/','en']);
  storage.setItem(key,JSON.stringify({...first,existingField:true}));
  const changed={service:'application',scope:'launch',audience:'individual'};
  const nextGuideId=carryBrief(changed,'fr',storage,webcrypto,now+15);
  const second=JSON.parse(storage.getItem(key));
  assert.equal(second.requestKey,first.requestKey);assert.equal(second.accessToken,first.accessToken);
  assert.notEqual(nextGuideId,guideId);
  assert.equal(second.existingField,true);assert.deepEqual(second.assistantBrief,{version:1,...changed,createdAt:now+15,guideId:nextGuideId});
  assert.deepEqual(JSON.parse(storage.getItem('fw-reading-once')),['/demarrer/application/','fr']);
  storage.removeItem(key); // The established form clears its identity after successful intake.
  carryBrief(changed,'fr',storage,webcrypto,now+3000);
  assert.notEqual(JSON.parse(storage.getItem(key)).requestKey,first.requestKey);
  storage.setItem(key,'{"pending":true}');
  carryBrief(checked,'fr',storage,webcrypto);
  assert.equal(storage.getItem(key),'{"pending":true}');
  assert.doesNotThrow(()=>carryBrief(checked,'en',null,webcrypto));
});
