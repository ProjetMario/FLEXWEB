import { priceTiers } from '../data/pricing.mjs';

const panelCopy = {
  web: {
    title: {fr: 'Les 3 formules web', en: 'Website packages'},
    note: {
      fr: 'La création se paie une seule fois. Le devis précise les frais de domaine et d’hébergement.',
      en: 'Website creation is a one-off cost. Your quote sets out domain and hosting fees.',
    },
  },
  mobile: {
    title: {fr: 'Les 3 budgets mobiles', en: 'Mobile app budgets'},
    note: {
      fr: 'Ces budgets sont indicatifs pour iOS et Android. Pour une application web seule, le devis dépend des fonctionnalités.',
      en: 'These estimates cover iOS and Android. For a web-only app, we quote based on the features you need.',
    },
  },
  selected: {fr: 'Votre choix', en: 'Your choice'},
  compare: {fr: 'Comparer les trois offres', en: 'Compare the three offers'},
  back: {fr: 'Revenir au choix de l’offre', en: 'Back to offer selection'},
};

const phrases = [
  panelCopy.web.title, panelCopy.web.note, panelCopy.mobile.title, panelCopy.mobile.note,
  panelCopy.selected, panelCopy.compare, panelCopy.back,
  ...[...priceTiers.web, ...priceTiers.mobile].flatMap(tier => [tier.name, tier.price, tier.scope]),
];
export const quoteOfferTranslations = Object.fromEntries(phrases.map(({fr, en}) => [fr, en]));

export function quoteOfferPrice(service, id) {
  const tiers = service === 'site' ? priceTiers.web : service === 'application' ? priceTiers.mobile : [];
  return tiers.find(tier => tier.id === id)?.price.fr;
}

export function renderQuoteOffers(h, service, selected, options = null) {
  const family = service === 'site' ? 'web' : service === 'application' ? 'mobile' : null;
  if (!family) return null;
  return h('aside', {
    id: 'comparer-offres', className: 'flow-aside quote-offers', tabIndex: -1,
    'aria-labelledby': 'titre-comparer-offres',
  },
  h('h2', {id: 'titre-comparer-offres'}, panelCopy[family].title.fr),
  h('ul', {className: 'quote-offers-list'}, priceTiers[family].map(tier => {
    const current = tier.id === selected;
    return h('li', {
      key: tier.id, className: 'quote-offer', 'data-tier': tier.id,
      'aria-current': current ? 'true' : undefined,
    },
    h('div', {className: 'quote-offer-heading'},
      h('h3', null, tier.name.fr),
      current && h('span', {className: 'quote-offer-selected'}, panelCopy.selected.fr)),
    h('p', {className: current ? 'quote-offer-price flow-price' : 'quote-offer-price'}, tier.price.fr),
    h('p', {className: 'quote-offer-scope'}, tier.scope.fr));
  })),
  h('p', {className: 'quote-offer-note'}, panelCopy[family].note.fr),
  options,
  h('a', {className: 'quote-offers-return', href: '#choix-formule'}, panelCopy.back.fr));
}
