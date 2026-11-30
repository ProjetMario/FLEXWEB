import assert from 'node:assert/strict';
import {parse} from 'parse5';
import {priceTiers} from '../src/data/pricing.mjs';
import {sha} from '../scripts/baseline.mjs';
import {mobileBudgetLinkRoutes} from '../redesign/offers/price-comparison.mjs';
import {pricingLocationFaq} from '../../src/data/geo/pricing-location.mjs';

const attr = (n,k) => n.attrs?.find(item=>item.name===k)?.value;
const text = n => n.value ?? (n.childNodes??[]).map(text).join('');
function find(n,fn,out=[]) {
  if(fn(n)) out.push(n);
  for(const child of n.childNodes??[]) find(child,fn,out);
  return out;
}
function single(items,message) {
  assert.equal(items.length,1,message);
  return items[0];
}
export async function checkMobileTierPages(host,files,receipt) {
  const preview = new URL(host).hostname !== 'flex-web.fr';
  if(preview) assert.equal(new URL(host).hostname,receipt.preview+'--flex-webb.netlify.app');
  async function get(path) {
    const response=await fetch(new URL(path,host),{redirect:'error',signal:AbortSignal.timeout(45000)});
    assert.equal(response.status,200,path);
    return response;
  }
  await Promise.all(mobileBudgetLinkRoutes.map(async route=>{
    const response=await get(route), doc=parse(await response.text());
    const tags = name => find(doc,n=>n.tagName===name);
    const lang=route.startsWith('/en/')?'en':'fr';
    single(tags('h1'),route);
    assert.equal(attr(single(tags('link').filter(n=>attr(n,'rel')==='canonical'),route),'href'),'https://flex-web.fr'+route);
    for(const n of tags('meta').filter(n=>['robots','googlebot','bingbot'].includes(attr(n,'name')))) assert.doesNotMatch(attr(n,'content'),/noindex|\bnone\b/i,route);
    if(!preview) assert.doesNotMatch(response.headers.get('x-robots-tag')??'',/noindex|\bnone\b/i,route);
    const section=single(tags('section').filter(n=>attr(n,'aria-labelledby')==='fw-prices-mobile'),route);
    const cards=find(section,n=>n.tagName==='li');
    assert.equal(cards.length,priceTiers.mobile.length);
    cards.forEach((card,i)=>{
      const tier=priceTiers.mobile[i],link=single(find(card,n=>n.tagName==='a'),route+' '+tier.id);
      assert.equal(attr(link,'href'),'/demarrer/application/?offre='+tier.id);
      assert.equal(attr(link,'data-conversion-event'),'quote_click');
      assert.equal(attr(link,'data-conversion-service'),'application');
      assert.ok(text(card).includes(tier.price[lang]),route);
      const names=attr(link,'aria-labelledby').split(/\s+/).map(id=>text(single(find(card,n=>attr(n,'id')===id),id)));
      assert.ok(names.includes(tier.name[lang]),route);
    });
    if(route.endsWith('/pricing/')) {
      const {question,answer}=pricingLocationFaq[lang];
      const details=single(tags('details').filter(n=>find(n,c=>c.tagName==='summary' && text(c).trim()===question).length),route);
      assert.equal(text(single(find(details,n=>n.tagName==='p'),route)).trim(),answer);
      const entities=tags('script').filter(n=>attr(n,'type')==='application/ld+json').flatMap(n=>{const d=JSON.parse(text(n));return d['@graph']??[d];});
      const faq=single(entities.filter(x=>x['@type']==='FAQPage'),route);
      assert.equal(single(faq.mainEntity.filter(q=>q.name===question),route).acceptedAnswer.text,answer);
    }
  }));
  await Promise.all(priceTiers.mobile.map(async tier=>{
    const route='/demarrer/application/?offre='+tier.id,doc=parse(await(await get(route)).text());
    assert.ok(find(doc,n=>n.tagName==='meta'&&attr(n,'name')==='robots'&&/noindex/i.test(attr(n,'content'))).length,route);
    const select=single(find(doc,n=>n.tagName==='select'&&attr(n,'name')==='applicationTier'),route);
    assert.deepEqual(find(select,n=>n.tagName==='option').map(n=>attr(n,'value')),priceTiers.mobile.map(t=>t.id));
    const module=single(find(doc,n=>n.tagName==='astro-island'&&attr(n,'component-url')?.includes('/StartApplication.')),route);
    const path=attr(module,'component-url');
    assert.equal(sha(Buffer.from(await(await get(path)).arrayBuffer())),receipt.changes[path.toLowerCase()].to,route);
  }));
  const dictionary='/language-assets/data/fr-en/page-8165419bdf39dade.json';
  const bytes=Buffer.from(await(await get(dictionary)).arrayBuffer());
  assert.equal(sha(bytes),files[dictionary]);
  assert.equal(JSON.parse(bytes).Essentielle,'Essential');
  console.log('Quatre pages commerciales, douze liens de devis, trois formules, FAQ FR/EN et lecteur contrôlés sur '+host);
}
