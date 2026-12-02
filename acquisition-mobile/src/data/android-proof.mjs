export const androidProofDate = '2026-12-02';

const listing = 'https://play.google.com/store/apps/details?id=com.footnation.app';
export const androidProofLinks = {
  fr: `${listing}&hl=fr&gl=FR`,
  en: `${listing}&hl=en&gl=FR`,
  ch: `${listing}&hl=fr&gl=CH`,
  be: `${listing}&hl=fr&gl=BE`,
};

const markets = new Map([
  ['/realisations/footnation/', 'fr'],
  ['/en/case-studies/footnation/', 'en'],
  ['/applications/android/', 'fr'],
  ['/en/applications/android/', 'en'],
  ['/creation-application-mobile/', 'fr'],
  ['/en/applications/', 'en'],
  ['/applications/suisse-romande/', 'ch'],
  ['/applications/belgique-francophone/', 'be'],
]);
export const androidProofRoutes = [...markets.keys()];

const copy = {
  fr: {
    text: 'FootNation dispose aussi d’une version Android. La fiche Google Play mentionne FLEX IMMO dans les informations sur le développeur.',
    label: 'Voir FootNation sur Google Play',
    appleLabel: 'App Store pour iPhone et iPad',
  },
  en: {
    text: 'FootNation also has an Android version. Its Google Play listing names FLEX IMMO in the developer details.',
    label: 'View FootNation on Google Play',
    appleLabel: 'App Store for iPhone and iPad',
  },
};

export function androidProofFor(route) {
  const market = markets.get(route);
  if (!market) return null;
  const lang = market === 'en' ? 'en' : 'fr';
  const country = market === 'ch' || market === 'be' ? market.toUpperCase() : 'FR';
  return {lang, country, href: androidProofLinks[market], ...copy[lang]};
}

export function renderAndroidProof(route) {
  const proof = androidProofFor(route);
  if (!proof) return '';
  return `<p data-footnation-android-proof>${proof.text} <a href="${proof.href.replaceAll('&', '&amp;')}">${proof.label}</a></p>`;
}
