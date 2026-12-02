import { androidProofDate, androidProofRoutes } from '../../../acquisition-mobile/src/data/android-proof.mjs';
import { citedWebsiteRoutes, websiteQuoteRevision } from '../../../acquisition-mobile/src/data/cited-website-quotes.mjs';
import { offersReviewed } from './offer-summary.mjs';

// Dates correspond to editorial revisions, independently of the build date.
export const editorialDates: Record<string, string> = {
  ...Object.fromEntries([
    '/creation-site-internet-pas-cher/', '/francophonie/',
    '/en/affordable-websites/', '/en/french-speaking-clients/',
    '/automatisation-ia/', '/crm-automatisation-entreprise/',
    '/about/', '/contact/', '/en/ai-automation/', '/en/crm/',
    '/en/about/', '/en/contact/',
  ].map(path => [path, '2026-11-03'])),
  '/journal/': '2026-11-13',
  ...Object.fromEntries([
    '/creation-site-internet/', '/creation-application-mobile/', '/pricing/',
    '/en/websites/', '/en/applications/', '/en/pricing/',
  ].map(path => [path, offersReviewed])),
  ...Object.fromEntries(citedWebsiteRoutes.map((path: string) => [path, websiteQuoteRevision])),
  ...Object.fromEntries(androidProofRoutes.map((path: string) => [path, androidProofDate])),
};

export const previouslyReviewedDates: Record<string, string> = {
  '/creation-site-internet-chambery/': '2026-11-05',
  '/creation-site-internet-annecy/': '2026-11-05',
  '/creation-site-internet-savoie/': '2026-11-05',
  '/creation-site-internet-vevey/': '2026-11-01',
};
