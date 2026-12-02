import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {prepareStaticDelta} from '../redesign/contact/prepare-static-delta.mjs';
import {reviewedPageDelta} from '../redesign/contact/reviewed-page-delta.mjs';
import {regionalMobileRoutes} from './regional-mobile-offers.mjs';
import {ensureRegionalMetrics, metricAssets} from './regional-mobile-metrics.mjs';

export const titlePrefix = 'Mesure des clics devis sur les applications mobiles régionales — ';
export const receiptFile = new URL('./regional-mobile-metrics-preview.json', import.meta.url);

const {compose, applyDelta:applyMetricsDelta, checkPages:checkMetricsPages} = reviewedPageDelta({
  routes:regionalMobileRoutes, transform:ensureRegionalMetrics, assets:metricAssets, titlePrefix,
});
export {applyMetricsDelta, checkMetricsPages};

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  assert.ok(process.argv.length === 4 && ['--prepare', '--dry-run'].includes(process.argv[2]));
  await prepareStaticDelta({baseId:process.argv[3], dryRun:process.argv[2] === '--dry-run',
    compose, applyDelta:applyMetricsDelta, checkPages:checkMetricsPages, receiptFile, titlePrefix});
}
