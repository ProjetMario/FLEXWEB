// Preserve the published offer comparison when a full Astro build replaces the archive.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {applyOfferPricing,offerPriceRoutes} from './price-comparison.mjs';

const directory=process.argv[2] || 'dist';
for(const route of offerPriceRoutes) {
  const file=join(directory,route,'index.html');
  const source=await readFile(file,'utf8');
  const result=applyOfferPricing(source,route);
  if(source!==result) await writeFile(file,result);
}
