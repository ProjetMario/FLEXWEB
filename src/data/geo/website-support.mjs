import quotes from '../../../apps/saas-platform/lib/automation/public-quotes.json' with {type: 'json'};

export const websiteSupportDate = '2026-12-02';
export const websiteSupportRoutes = [
  '/creation-site-internet-pas-cher/', '/en/affordable-websites/',
  '/guides/preparer-projet-site-internet/', '/en/pricing/',
];

function monthlyPrice(id, lang) {
  const cents = quotes.options.find(option => option.id === id).monthlyCents;
  const price = new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', {
    style: 'currency', currency: 'EUR', maximumFractionDigits: 0,
  }).format(cents / 100);
  return lang === 'fr' ? price + ' TTC par mois' : price + '/month including French taxes';
}

export const websiteSupportFr = {
  rows: [
    ['Maintenance du site', monthlyPrice('maintenance', 'fr'), 'Maintenance simple et modifications de contenu prévues au devis.'],
    ['CRM, automatisation et référencement', monthlyPrice('crm', 'fr'), 'Outils et actions de suivi définis au devis.'],
  ],
  scope: `La maintenance simple et les modifications de contenu sont proposées à ${monthlyPrice('maintenance', 'fr')}. Le suivi du CRM, des automatisations et du référencement est proposé à ${monthlyPrice('crm', 'fr')}. Le devis précise les interventions et les outils concernés.`,
  faq: `Non. La création est un paiement unique. Vous pouvez choisir la maintenance simple et les modifications de contenu à ${monthlyPrice('maintenance', 'fr')}, le suivi du CRM, des automatisations et du référencement à ${monthlyPrice('crm', 'fr')}, les deux options ou aucune. Le devis précise les éventuels frais de domaine, d’hébergement et de services tiers.`,
};

export const websiteSupportEn = {
  rows: [
    ['Website maintenance', monthlyPrice('maintenance', 'en'), 'Basic maintenance and content changes agreed in the quote.'],
    ['CRM, automation and SEO', monthlyPrice('crm', 'en'), 'The quote specifies the tools and ongoing work.'],
  ],
  paragraphs: [
    `Website maintenance costs ${monthlyPrice('maintenance', 'en')} and covers basic maintenance and the content changes agreed in the quote.`,
    `CRM, automation and search engine optimisation (SEO) support costs ${monthlyPrice('crm', 'en')}. The quote specifies the tools and ongoing work.`,
    'You can choose either monthly option, both or neither. Setup is a separate one-time payment.',
  ],
  faq: `No. Setup is a one-time payment. You can choose basic maintenance and content changes at ${monthlyPrice('maintenance', 'en')}, CRM, automation and SEO support at ${monthlyPrice('crm', 'en')}, both options or neither. The quote lists any separate domain, hosting and third-party fees.`,
};
