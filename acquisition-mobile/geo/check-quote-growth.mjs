import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';
import {parse} from 'parse5';
import {parallel} from '../catalogue/netlify.mjs';
import {sha} from '../scripts/baseline.mjs';
import {priceTiers} from '../src/data/pricing.mjs';
import {faqByRoute,swissStore} from '../src/data/mobile-evidence.mjs';
import {publishedAddresses} from '../../scripts/contact/public-contact.mjs';
import {quoteEntryRoutes} from './quote-entry.mjs';

const attr=(node,key)=>node.attrs?.find(item=>item.name===key)?.value;
const text=node=>node.value??(node.childNodes??[]).map(text).join('');
const normalize=value=>value.replace(/\s+/gu,' ').trim();
function elements(root,match) {
  const found=[];
  function visit(node) {
    if(node.tagName && match(node)) found.push(node);
    for(const child of node.childNodes??[]) visit(child);
  }
  visit(root);
  return found;
}
async function get(origin,path) {
  for(let attempt=0;;attempt++) {
    try {
      const response=await fetch(new URL(path,origin),{redirect:'error',signal:AbortSignal.timeout(35000)});
      if([429,500,502,503,504].includes(response.status) && attempt<2) {
        await response.arrayBuffer();
        await sleep(1500*(attempt+1));
        continue;
      }
      assert.equal(response.status,200,path);
      return {bytes:Buffer.from(await response.arrayBuffer()),headers:response.headers};
    } catch(error) {
      if(error.code==='ERR_ASSERTION' || attempt===2) throw error;
      await sleep(1500*(attempt+1));
    }
  }
}
export async function checkQuoteGrowthPages(host,files,receipt) {
  const isPreview=new URL(host).hostname===receipt.preview+'--flex-webb.netlify.app';
  const paths=Object.keys(receipt.changes).filter(path=>path.endsWith('/index.html'));
  const quote='/demarrer/application/';
  for(const route of [quote,'/pricing/',...faqByRoute.keys(),...quoteEntryRoutes]) assert.ok(paths.includes(route+'index.html'),route);
  await parallel(paths,5,async path=>{
    const route=path.slice(0,-'index.html'.length);
    const {bytes,headers}=await get(host,route);
    const html=bytes.toString(),doc=parse(html);
    const all=fn=>elements(doc,fn);
    const tags=tag=>all(n=>n.tagName===tag);
    const main=tags('main')[0]??doc;
    const links=tags('a').map(n=>attr(n,'href'));
    assert.deepEqual(publishedAddresses(html),[],route);
    assert.equal(tags('h1').length,1,route);
    const robots=tags('meta').filter(n=>['robots','googlebot','bingbot'].includes(attr(n,'name'))).map(n=>attr(n,'content')).join(',');
    if(route===quote) {
      assert.match(robots,/noindex/i);
      for(const tier of priceTiers.mobile) assert.ok(normalize(text(main)).includes(normalize(tier.price.fr)),route+' '+tier.id);
      assert.ok(normalize(text(main)).includes('Suisse romande'));
      const select=tags('select').find(n=>attr(n,'name')==='applicationTier');
      assert.ok(select);
      assert.deepEqual(elements(select,n=>n.tagName==='option').map(n=>attr(n,'value')),priceTiers.mobile.map(t=>t.id));
      const module=tags('astro-island').map(n=>attr(n,'component-url')).find(s=>s?.includes('/StartApplication.'));
      assert.ok(module,'Module de devis absent');
      assert.equal(sha((await get(host,module)).bytes),files[module.toLowerCase()]);
      return;
    }
    assert.doesNotMatch(robots,/noindex|\bnone\b/i,route);
    // Netlify adds its own noindex HTTP header to immutable deploy previews.
    if(!isPreview) assert.doesNotMatch(headers.get('x-robots-tag')??'',/noindex|\bnone\b/i,route);
    assert.deepEqual(tags('link').filter(n=>attr(n,'rel')==='canonical').map(n=>attr(n,'href')),['https://flex-web.fr'+route],route);
    const schema=tags('script').filter(n=>attr(n,'type')==='application/ld+json').flatMap(n=>{const data=JSON.parse(text(n));return data['@graph']??[data];});
    if(route.startsWith('/creation-site-internet-') && route!=='/creation-site-internet-pas-cher/') {
      const offers=schema.find(record=>record['@type']==='Service')?.offers??[];
      assert.deepEqual(offers.map(o=>o.name),priceTiers.web.map(t=>t.name.fr),route);
      assert.deepEqual(offers.map(o=>Number(o.priceSpecification.price??o.priceSpecification.minPrice)),priceTiers.web.map(t=>t.amount??t.min));
      assert.equal(offers[2].priceSpecification.price,undefined);
      assert.equal(offers[2].price,undefined);
      assert.ok(offers.every(o=>o.priceSpecification.valueAddedTaxIncluded && o.priceSpecification.priceCurrency==='EUR'));
      const qs=schema.find(record=>record['@type']==='FAQPage')?.mainEntity??[];
      const visible=tags('details').map(n=>normalize(text(n)));
      assert.ok(qs.some(q=>q.acceptedAnswer.text.includes('590 € TTC') && /à partir de 990 € TTC/.test(q.acceptedAnswer.text) && visible.some(v=>v.includes(normalize(q.acceptedAnswer.text)))),route);
    }
    const addedFaq=faqByRoute.get(route);
    if(addedFaq) {
      const structured=schema.find(record=>record['@type']==='FAQPage')?.mainEntity??[];
      assert.ok(structured.some(q=>q.name===addedFaq.question && q.acceptedAnswer.text===addedFaq.answer),route);
      assert.ok(tags('details').some(n=>normalize(text(n)).includes(normalize(addedFaq.answer))),route);
    }
    if(route.endsWith('/footnation/') || route==='/applications/suisse-romande/') assert.ok(links.includes(swissStore[route.startsWith('/en/')?'en':'fr']),route);
    if(route==='/pricing/') {
      const premium=tags('article').find(n=>elements(n,h=>h.tagName==='h2' && text(h).trim()==='Premium').length);
      assert.ok(premium && normalize(text(premium)).includes('Dès 990 € TTC'),route);
    }
    if(quoteEntryRoutes.includes(route)) {
      const content=elements(main,()=>true);
      const start=content.findIndex(n=>attr(n,'data-flexweb-quote-entry')!==undefined);
      const nextHeading=content.findIndex(n=>n.tagName==='h2');
      assert.ok(start>=0 && (nextHeading<0 || start<nextHeading),'Accès au devis absent de l’introduction de '+route);
      assert.ok(elements(content[start],n=>n.tagName==='a' && attr(n,'href')==='/demarrer/?service=site').length,route);
      assert.ok(elements(main,n=>n.tagName==='a' && attr(n,'href')==='tel:+33757830262').length,route);
    }
  });
  for(const path of Object.keys(receipt.changes).filter(path=>path.startsWith('/language-assets/data/')&&path.endsWith('.json'))) {
    const {bytes}=await get(host,path);assert.equal(sha(bytes),files[path],path);
  }
  console.log(paths.length+' pages contrôlées sur '+host+' (devis, liens, tarifs, accès, JSON-LD).');
}
