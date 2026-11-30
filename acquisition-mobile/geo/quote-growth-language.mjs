import {priceTiers} from '../src/data/pricing.mjs';

export const quoteGrowthDictionaryPath = '/language-assets/data/fr-en/common.json';

const tierLabels = priceTiers.web.map(tier => [
  tier.name.fr + ' ' + (tier.min ? 'à partir de ' + tier.min + ' € TTC' : tier.price.fr),
  tier.name.en + ' ' + (tier.min ? 'from ' + tier.price.en.replace(/^From /, '') : tier.price.en),
]);
const frSummary = tierLabels.map(([fr]) => fr).join(', ');
const enSummary = tierLabels.map(([,en]) => en).join(', ');
const essential = priceTiers.web.find(tier => tier.id === 'essentielle');

// The reading tool translates individual DOM text nodes. A sentence split by
// <strong> in the comparison is a single text node in the visible FAQ.
const entries = Object.fromEntries([
  ...tierLabels,
  ['Trois formules pour créer votre site :', 'Choose from three website packages:'],
  ['Trois formules sont proposées pour la création du site :', 'We offer three website packages:'],
  ['. La création est payée une seule fois. Le devis confirme les pages, la personnalisation, les contenus et les fonctionnalités retenus.',
    '. You pay once for the website. The quote confirms the pages, customisation, content and features included.'],
  ['. Un site vitrine jusqu’à cinq pages avec un formulaire de contact.',
    '. A brochure website with up to five pages and a contact form.'],
  ['. Un site vitrine avec des pages et des contenus structurés pour la recherche web et IA.',
    '. A brochure website with pages and content structured for web and AI search.'],
  ['. Un site connecté au CRM, avec back-office et automatisations définis au devis. La création est payée une seule fois.',
    '. A website connected to your CRM, with an admin area and automations specified in the quote. You pay once for the website.'],
  [`Trois formules sont proposées pour la création du site : ${frSummary}. La création est payée une seule fois. Maintenance avec modifications : 49 € TTC/mois en option. CRM, automatisation et référencement : 99 € TTC/mois en option, selon le périmètre du devis.`,
    `We offer three website packages: ${enSummary}. You pay once for the website. Optional maintenance and changes cost €49 incl. VAT per month. Optional CRM, automation and SEO support costs €99 incl. VAT per month, with the scope agreed in your quote.`],
  [`Non. La création du site est payée une seule fois, selon la formule choisie : ${frSummary}. La maintenance à 49 € TTC/mois et l'option CRM, automatisation et référencement à 99 € TTC/mois sont facultatives. Le devis précise les prestations choisies.`,
    `No. You pay once for your chosen website package: ${enSummary}. Maintenance at €49 incl. VAT per month and CRM, automation and SEO support at €99 incl. VAT per month are optional. Your quote lists the services you choose.`],
  [`Site vitrine ${essential.name.fr} · ${essential.price.fr}`, `${essential.name.en} brochure website · ${essential.price.en}`],
  ['en paiement unique.', 'as a one-off payment.'],
  ['Voir les prestations et les options', 'See the services and optional extras'],
  ['Demander un devis pour mon site', 'Request a quote for my website'],
]);

export function applyQuoteGrowthDictionary(json) {
  const dictionary = JSON.parse(json);
  return JSON.stringify({...dictionary, ...entries});
}
