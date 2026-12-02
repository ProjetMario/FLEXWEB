import {ensureMetricModule, referralAssets} from './offer-referrals.mjs';
import {regionalMobileRoutes} from './regional-mobile-offers.mjs';

const conversion = {
  entry: '/mobile-assets/ConversionEvents.astro_astro_type_script_index_0_lang.C74SQzFg.js',
  source: /ConversionEvents/i,
  inline: /quote_click|trackConversionEvent|ConversionEvents/i,
};

// These two entries and their shared import are already served on the national mobile offer.
export const metricAssets = Object.freeze({
  ...referralAssets,
  [conversion.entry]: '279ea41b58cb149da0f3a7a0e15b71b95cd17dc3',
});

export function ensureRegionalMetrics(html, route) {
  if (!regionalMobileRoutes.includes(route)) return html;
  return ensureMetricModule(ensureMetricModule(html, route), route, conversion);
}
