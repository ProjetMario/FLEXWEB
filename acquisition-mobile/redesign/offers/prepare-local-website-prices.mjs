// Prepare the local pages for an offline differential, pinned to one immutable Netlify release.
// node prepare-local-website-prices.mjs DEPLOY_ID EMPTY_OUTPUT_DIRECTORY
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {parseSitemap} from '../../catalogue/inventory.mjs';
import {parallel,rawFile} from '../../catalogue/netlify.mjs';
import {applyLocalWebsitePricing} from './local-website-pricing.mjs';
import {applyOfferPricing} from './price-comparison.mjs';

const [id,output]=process.argv.slice(2);
assert.match(id??'', /^[a-f0-9]{24}$/, 'Supply an immutable deploy ID');
assert.ok(output,'Supply an empty output directory');
const dir=resolve(output);
await mkdir(dir,{recursive:true});
assert.equal((await readdir(dir)).length,0,'Use an empty output directory');
const locations=await readdir(new URL('../../../src/content/locations/',import.meta.url));
const locals=locations.filter(name=>/^creation-site-internet-[a-z0-9-]+\.md$/.test(name)).map(name=>'/'+name.slice(0,-3)+'/').sort();
const published=new Set(parseSitemap((await rawFile(id,'/sitemaps/territoires-1.xml')).toString()).map(entry=>new URL(entry.loc).pathname));
assert.ok(locals.length);
for(const route of locals) assert.ok(published.has(route),'Missing sitemap entry '+route);
const sha=html=>createHash('sha1').update(html).digest('hex');
const files={};
await parallel([...locals,'/pricing/'],4,async route=>{
  const path=route+'index.html';
  const source=(await rawFile(id,path)).toString('utf8');
  const update=route==='/pricing/' ? applyOfferPricing : applyLocalWebsitePricing;
  if(route==='/pricing/') assert.ok(source.includes('data-offer-price-comparison'),'Expected published pricing comparison');
  const result=update(source,route);
  assert.equal(update(result,route),result,'Unstable output for '+route);
  if(result===source) return;
  if(route==='/pricing/') {
    // The published comparison also owns quote links. Only permit the missing
    // minimum-price qualifier to change in this narrowly scoped differential.
    let first=0;
    while(first<source.length && source[first]===result[first]) first++;
    assert.equal(result,source.slice(0,first)+'Dès '+source.slice(first),'Unexpected additional price-page change');
  }
  await mkdir(join(dir,route),{recursive:true});
  await writeFile(join(dir,path),result);
  files[path]={before:sha(source),after:sha(result)};
});
// A complete manifest only exists when every page has been processed successfully.
await writeFile(join(dir,'manifest.json'),JSON.stringify({base:id,files:Object.fromEntries(Object.entries(files).sort())},null,2)+'\n');
console.log(locals.length+' local pages checked, '+Object.keys(files).length+' changed HTML files');
