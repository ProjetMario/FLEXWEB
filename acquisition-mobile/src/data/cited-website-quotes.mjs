// Released routes from https://flex-web.fr/sitemaps/territoires-1.xml, checked against
// the published location markdown and the HTTP inventory on 2026-12-03.
import routes from './territorial-website-routes.json' with {type:'json'};

export const territorialWebsiteRoutes = Object.freeze(routes);
const firstRevision = new Set(['/creation-site-internet-vevey/', '/creation-site-internet-domancy/']);
export const websiteQuoteRevision = '2026-12-03';

export function websiteQuoteRevisionFor(route) {
  if (!territorialWebsiteRoutes.includes(route)) throw new Error('Unknown territorial website route: ' + route);
  return firstRevision.has(route) ? '2026-12-02' : websiteQuoteRevision;
}

export const websiteQuote = '/demarrer/?service=site';
export const websiteTiers = ['essentielle', 'business', 'premium'];
export function websiteTierQuote(tier) {
  if (!websiteTiers.includes(tier)) throw new Error('Unknown website tier: ' + tier);
  return websiteQuote + '&offre=' + tier;
}

// A backdrop filter makes the sticky header the containing block for its fixed drawer.
// Release it only while the mobile drawer is open so its links can receive taps.
export const websiteDrawerStyle = 'astro-island[opts*="Navbar"] > nav:has(.fixed){-webkit-backdrop-filter:none!important;backdrop-filter:none!important}';
