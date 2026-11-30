import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {parse} from 'parse5';
import {sha} from '../scripts/baseline.mjs';
import {parallel} from '../catalogue/netlify.mjs';
import {offerPriceRoutes} from '../redesign/offers/price-comparison.mjs';
import {geoResourceRoutes} from './public-resources.mjs';
import {priceTiers} from '../src/data/pricing.mjs';
import {publishedAddresses} from '../../scripts/contact/public-contact.mjs';

async function publicFile(host,path) {
  const response=await fetch(new URL(path,host),{redirect:'error',signal:AbortSignal.timeout(45000)});
  assert.equal(response.status,200,path);
  return Buffer.from(await response.arrayBuffer());
}
const attr=(node,key)=>node.attrs?.find(a=>a.name===key)?.value;
function walk(node,fn) {
  fn(node);
  for (const child of node.childNodes??[]) walk(child,fn);
}
function verifyHTML(html,route) {
  const found=[];
  walk(parse(html),node=>{if (node.tagName) found.push(node)});
  const all=tag=>found.filter(n=>n.tagName===tag);
  const has=(tag,key,value)=>all(tag).some(n=>attr(n,key)===value);
  assert.deepEqual(publishedAddresses(html),[],route);
  if(route.startsWith('/demarrer/')) {
    const field=all('select').filter(n=>attr(n,'name')==='declaredSource');
    assert.equal(field.length,1,route);
    assert.equal(attr(field[0],'required'),undefined);
    assert.ok(has('option','value','chatgpt') && has('option','value','claude') && has('option','value','gemini'));
    assert.ok(all('meta').some(n=>attr(n,'name')==='robots' && /noindex/i.test(attr(n,'content'))));
    return;
  }
  assert.equal(all('h1').length,1,route);
  assert.ok(all('link').some(n=>attr(n,'rel')==='canonical' && attr(n,'href')==='https://flex-web.fr'+route),route);
  assert.ok(!all('meta').some(n=>attr(n,'name')==='robots' && /noindex/i.test(attr(n,'content'))),route);
  for(const script of all('script').filter(n=>attr(n,'type')==='application/ld+json'))JSON.parse(script.childNodes[0].value);
  if(offerPriceRoutes.includes(route)) {
    const en=route.startsWith('/en/');
    const kinds=route.endsWith('/pricing/')?['web','mobile']:[route.includes('application')?'mobile':'web'];
    assert.equal(found.filter(n=>attr(n,'data-offer-price-comparison')!==undefined).length,1,route);
    for(const kind of kinds) {
      assert.ok(has('h2','id','fw-prices-'+kind),route);
      for (const tier of priceTiers[kind]) assert.ok(html.includes(tier.price[en?'en':'fr']),route+': '+tier.id);
      if(kind==='mobile') assert.ok(all('a').some(n=>attr(n,'href')?.includes('apps.apple.com/') && attr(n,'href').includes('6803557829')),route);
    }
  } else assert.ok(has('section','aria-labelledby','local-application-brief'),route);
}
export async function checkGeoPages(host,_files,receipt) {
  const routes=[...offerPriceRoutes,...geoResourceRoutes,'/demarrer/','/demarrer/application/'];
  await parallel(routes,4,async route=>{
    const file=await publicFile(host,route);
    if(route.endsWith('/')) verifyHTML(file.toString(),route);
    else {
      assert.deepEqual(publishedAddresses(file.toString()),[],route);
      for(const tier of [...priceTiers.web,...priceTiers.mobile]) assert.ok(file.toString().includes(tier.price.fr),route+': '+tier.id);
    }
  });
  for(const [path,change] of Object.entries(receipt.changes)) {
    if(!path.endsWith('.html')) assert.equal(sha(await publicFile(host,path)),change.to,path);
  }
  console.log(routes.length+' ressources et devis vérifiés sur '+host);
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
  const {readFile}=await import('node:fs/promises');
  const receipt=JSON.parse(await readFile(new URL('./preview.json',import.meta.url)));
  await checkGeoPages(process.argv[2],null,receipt);
}
