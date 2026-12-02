import {createHash} from 'node:crypto';
import {regionalMobileTranslations} from './regional-mobile-offers.mjs';

export function regionalDictionaryPath(route) {
  const key = createHash('sha256').update(route).digest('hex').slice(0, 16);
  return '/language-assets/data/fr-en/page-' + key + '.json';
}

export function applyRegionalDictionary(json, route) {
  return JSON.stringify({...JSON.parse(json), ...regionalMobileTranslations(route)}) + '\n';
}
