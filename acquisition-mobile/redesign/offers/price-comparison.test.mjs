import assert from 'node:assert/strict';
import test from 'node:test';
import {parse} from 'parse5';
import {applyMobileBudgetLinks,applyOfferPricing,mobileBudgetLinkRoutes,offerPriceRoutes} from './price-comparison.mjs';
import {priceTiers} from '../../src/data/pricing.mjs';
import {makeDictionary} from '../../../public/language-assets/dictionary.mjs';
import {readFile} from 'node:fs/promises';

const template = '<!doctype html><html><head><title>Offers</title><meta name="description" content="Old"><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","@id":"https://flex-web.fr/#organization"}]}</script></head><body><main><header><h1>Offers</h1><p>Intro</p><a href="/demarrer/">Quote</a></header><section id="budgets"><ul><li>Previous range</li></ul></section></main></body></html>';
const collect = (node,predicate) => [...(predicate(node)?[node]:[]),...(node.childNodes??[]).flatMap(child=>collect(child,predicate))];
const attr = (node,key)=>node.attrs?.find(a=>a.name===key)?.value;

for(const route of offerPriceRoutes) test('Public price comparison '+route,()=>{
  const html=applyOfferPricing(template,route);
  assert.equal(applyOfferPricing(html,route),html,'Reapplying must be stable');
  assert.equal(applyOfferPricing(html.replace('price-list','old-list'),route),html,'Refresh previous prices and markup');
  const doc=parse(html), pricing=route.endsWith('/pricing/');
  const kinds=pricing?['web','mobile']:[route.includes('application')?'mobile':'web'];
  const lang=route.startsWith('/en/')?'en':'fr';
  assert.equal(collect(doc,n=>n.tagName==='h1').length,1);
  const lists=collect(doc,n=>attr(n,'class')==='fw-price-list');
  assert.equal(lists.length,kinds.length);
  for(const [i,kind] of kinds.entries()) {
    assert.deepEqual(collect(lists[i],n=>n.tagName==='strong').map(n=>n.childNodes[0].value),priceTiers[kind].map(t=>t.price[lang]));
  }
  for(const id of collect(doc,n=>attr(n,'id')).map(n=>attr(n,'id'))) assert.equal(collect(doc,n=>attr(n,'id')===id).length,1);
  if(kinds.includes('web')) for(const tier of priceTiers.web) assert.ok(collect(doc,n=>attr(n,'href')==='/demarrer/?service=site&offre='+tier.id).length);
  if(kinds.includes('mobile')) {
    assert.ok(html.includes('https://apps.apple.com/fr/app/footnation/id6803557829'));
    const cards=collect(lists.at(-1),n=>n.tagName==='li');
    for(const [i,tier] of priceTiers.mobile.entries()) {
      const [link]=collect(cards[i],n=>n.tagName==='a');
      assert.equal(attr(link,'href'),'/demarrer/application/?offre='+tier.id);
      assert.equal(attr(link,'data-conversion-service'),'application');
      assert.equal(attr(link,'data-conversion-event'),'quote_click');
      assert.equal(link.childNodes[0].value,lang==='fr'?'Demander un devis':'Request a quote');
      const name=collect(cards[i],n=>n.tagName==='span')[0];
      assert.equal(attr(link,'aria-labelledby'),attr(link,'id')+' '+attr(name,'id'));
      assert.equal(name.childNodes[0].value,tier.name[lang]);
    }
  }
  if(pricing) {
    const catalog=collect(doc,n=>n.tagName==='script').map(n=>JSON.parse(n.childNodes[0].value)).find(s=>s['@type']==='OfferCatalog');
    assert.equal(catalog.itemListElement.length,6);
    assert.equal(catalog.itemListElement[2].priceSpecification.minPrice,990);
    assert.ok(!('minPrice' in catalog.itemListElement[5].priceSpecification));
  }
});
test('Landing page is preserved',()=>assert.equal(applyOfferPricing(template,'/'),template));
test('A published Premium card states its minimum, including when TTC is a separate element',()=>{
  const pricing=applyOfferPricing(template,'/pricing/');
  const card='<article><h2>Premium</h2><p>990&nbsp;€ <span>TTC</span></p></article>';
  const crm='<article><h2>CRM</h2><p>990&nbsp;€ <span>TTC</span></p></article>';
  const html=pricing.replace('</main>',card+crm+'</main>');
  const result=applyOfferPricing(html,'/pricing/');
  assert.ok(result.includes(card.replace('<p>990','<p>Dès 990')));
  assert.ok(result.includes(crm));
  assert.equal(applyOfferPricing(result,'/pricing/'),result);
});
test('Native build keeps billing catalogue and links the actual intake options',()=>{
  const old={'@type':'OfferCatalog','@id':'https://flex-web.fr/pricing/#offers',itemListElement:[
    {name:'Visibilité',price:'590',url:'https://flex-web.fr/demarrer/?service=site&offre=visibilite'},
    {name:'CRM',price:'990',url:'https://flex-web.fr/demarrer/?service=automation&offre=crm-automation'},
    {name:'Maintenance',price:'49',url:'https://flex-web.fr/pricing/#options'},
  ]};
  const input=template.replace('</head>','<script type="application/ld+json">'+JSON.stringify(old)+'</script></head>');
  const apply=h=>applyOfferPricing(h,'/pricing/',{legacyQuoteFlow:true});
  const result=apply(input);assert.equal(apply(result),result);
  const doc=parse(result), schemas=collect(doc,n=>n.tagName==='script').flatMap(n=>{const data=JSON.parse(n.childNodes[0].value);return data['@graph']??[data]});
  assert.deepEqual(schemas.filter(s=>s['@type']==='OfferCatalog'),[old]);
  assert.deepEqual(schemas.filter(s=>s['@type']==='Service').map(s=>s.offers.length),[3,3]);
  const links=collect(doc,n=>attr(n,'data-conversion-service')==='site').map(n=>attr(n,'href'));
  assert.deepEqual(links,['/demarrer/?service=site&offre=essentielle','/demarrer/?service=site&offre=visibilite','/contact/']);
});
test('A native build links only the available case study, contact and app form routes',async t=>{
  const {mkdtemp,mkdir,readFile,rm,writeFile}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const {buildPriceComparisons}=await import('./build-price-comparison.mjs');
  const dir=await mkdtemp(join(tmpdir(),'fw-price-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const put=async(route,html)=>{await mkdir(join(dir,route),{recursive:true});await writeFile(join(dir,route,'index.html'),html);};
  const read=route=>readFile(join(dir,route,'index.html'),'utf8');
  const quote='<a href="/demarrer/application/?lang=en&amp;service=unused#brief">App quote</a>';
  for(const route of offerPriceRoutes) await put(route,template.replace('</main>',quote+'</main>'));
  await put('/demarrer/','<select><option value="visibilite">Business</option></select>');
  await put('/contact/','Contact');
  await put('/realisations/footnation/','Exemple');
  await buildPriceComparisons(dir);
  const en=await read('/en/pricing/'),fr=await read('/pricing/');
  assert.ok(!en.includes('/en/case-studies/footnation/'));
  assert.ok(en.includes('https://apps.apple.com/fr/app/footnation/id6803557829'));
  assert.ok(fr.includes('/realisations/footnation/'));
  assert.ok(en.includes('href="/contact/"'));
  assert.ok(en.includes('href="/demarrer/?lang=en&amp;service=application#brief"'));
  assert.ok(!en.includes('href="/demarrer/application/'));
  for(const t of priceTiers.mobile) assert.ok(en.includes('href="/demarrer/?offre='+t.id+'&amp;service=application"'));
  await buildPriceComparisons(dir);assert.equal(await read('/en/pricing/'),en);
});

test('Archived mobile budgets gain only their three named links, preserving newer edits',async()=>{
  const dictionary = dir => readFile(new URL('../../../public/language-assets/data/'+dir+'/common.json',import.meta.url),'utf8').then(JSON.parse).then(makeDictionary);
  const translate=await dictionary('fr-en'),translateBack=await dictionary('en-fr');
  assert.equal(translate('Demander un devis'),'Request a quote');
  assert.equal(translateBack('Request a quote'),'Demander un devis');
  for(const route of mobileBudgetLinkRoutes) {
    const canonical='<link rel="canonical" href="https://flex-web.fr'+route+'">';
    const reference=applyOfferPricing(template.replace('</head>',canonical+'</head>'),route)
      .replace('</main>','<aside data-current="yes">Nouvelle publication.</aside></main>')
      .replace(/(fw-mobile-name-business">Business<\/span><strong>)[^<]+/,'$1Budget indiqué dans le devis');
    const old=reference.replace(/ id="fw-mobile-name-[^"]+"/g,'').replace(/<a id="fw-mobile-quote-[^"]+"[^>]+>[^<]+<\/a>/g,'');
    assert.notEqual(old,reference);
    assert.equal(applyMobileBudgetLinks(old,route),reference);
    assert.equal(applyMobileBudgetLinks(reference,route),reference);
    assert.throws(()=>applyMobileBudgetLinks(old.replace('fw-prices-mobile','other-id').replace('aria-labelledby="fw-prices-mobile"','aria-labelledby="other-id"'),route),/Missing mobile budgets/);
    assert.throws(()=>applyMobileBudgetLinks(old.replace(canonical,''),route),/Unexpected canonical/);
  }
  for(const route of ['/','/creation-site-internet/','/en/websites/','/applications/prix/']) assert.equal(applyMobileBudgetLinks(template,route),template);
});
