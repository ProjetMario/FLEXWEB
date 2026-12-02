export const citedWebsiteRoutes = ['/creation-site-internet-vevey/', '/creation-site-internet-domancy/'];
export const websiteQuoteRevision = '2026-12-02';
export const websiteQuote = '/demarrer/?service=site';
export const websiteTiers = ['essentielle', 'business', 'premium'];
export function websiteTierQuote(tier) {
  if (!websiteTiers.includes(tier)) throw new Error('Unknown website tier: ' + tier);
  return websiteQuote + '&offre=' + tier;
}

// A backdrop filter makes the sticky header the containing block for its fixed drawer.
// Release it only while the mobile drawer is open so its links can receive taps.
export const websiteDrawerStyle = 'astro-island[opts*="Navbar"] > nav:has(.fixed){-webkit-backdrop-filter:none!important;backdrop-filter:none!important}';
