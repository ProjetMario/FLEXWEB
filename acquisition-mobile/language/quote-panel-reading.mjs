import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {priceTiers} from '../src/data/pricing.mjs';
import {quoteOfferTranslations} from '../src/components/quote-offers.mjs';

export const quotePanelRoutes = ['/demarrer/', '/demarrer/application/'];
const data = '/language-assets/data/';
const digest = route => createHash('sha256').update(route).digest('hex');

export function quoteDictionaryPath(route) {
  assert.ok(quotePanelRoutes.includes(route));
  return `${data}fr-en/page-${digest(route).slice(0, 16)}.json`;
}

// Follow the deployed reader's routing table before modifying its page-local dictionary.
export async function quotePanelDictionary(route, read) {
  const hash = digest(route);
  const index = JSON.parse(await read(`${data}routes/${hash.slice(0, 2)}.json`));
  const group = 'page-' + hash.slice(0, 16);
  assert.deepEqual(index[hash.slice(2, 18)], [group, null, null], `Unexpected reading route for ${route}`);
  const path = quoteDictionaryPath(route);
  const translations = JSON.parse(await read(path));
  // Each HTML option has one text node combining its label, dash and price.
  const options = Object.fromEntries([...priceTiers.web, ...priceTiers.mobile].map(tier => [
    `${tier.name.fr} — ${tier.price.fr}`, `${tier.name.en} — ${tier.price.en}`,
  ]));
  return [path, Buffer.from(JSON.stringify({...translations, ...quoteOfferTranslations, ...options}))];
}
