import {individualQuoteCopy} from './individual-quote-copy.mjs';

export const individualQuoteDictionaryPath = '/language-assets/data/fr-en/locations-particuliers.json';

export function applyIndividualQuoteEnglishDictionary(rawUtf8) {
  const entries = JSON.parse(rawUtf8);
  const {fr, en} = individualQuoteCopy;
  for (const brand of ['{p0}', 'Flex-Web']) {
    delete entries[`Le formulaire de devis en ligne est actuellement réservé aux professionnels. ${brand} accepte les projets de particuliers ; contactez-nous par e-mail pour préciser le périmètre et les conditions applicables.`];
  }
  for (const field of ['instructions', 'contactText', 'contactLabel']) {
    entries[fr[field]] = en[field];
  }
  for (const field of ['primary', 'secondary']) {
    entries[fr[field] + ' →'] = en[field] + ' →';
  }
  return JSON.stringify(entries) + '\n';
}
