import { androidProofDate, androidProofRoutes } from '../../../acquisition-mobile/src/data/android-proof.mjs';
import { territorialWebsiteRoutes, websiteQuoteRevisionFor } from '../../../acquisition-mobile/src/data/cited-website-quotes.mjs';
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
  ...Object.fromEntries(androidProofRoutes.map((path: string) => [path, androidProofDate])),
};

export const previouslyReviewedDates: Record<string, string> = {
  ...Object.fromEntries(territorialWebsiteRoutes.map((path: string) => [path, websiteQuoteRevisionFor(path)])),
};
