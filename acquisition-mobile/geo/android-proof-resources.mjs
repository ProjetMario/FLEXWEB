import assert from 'node:assert/strict';
import {androidProofSource, proofStore} from '../../src/data/geo/offer-summary.mjs';

export const androidSummaryPaths = ['/llms.txt', '/llms-full.txt', '/ai-overview.txt'];

export function addAndroidSummary(text) {
  const apple = '- [FootNation sur l’App Store](' + proofStore + ')';
  const play = '- ' + androidProofSource;
  const lines = text.split('\n');
  assert.equal(lines.filter(line => line === apple).length, 1, 'Expected one published Apple listing');
  const existing = lines.filter(line => line.includes('com.footnation.app'));
  if (!existing.length) lines.splice(lines.indexOf(apple) + 1, 0, play);
  else assert.deepEqual(existing, [play], 'Unexpected Google Play listing');
  // Keep the existing case study URLs and update only their platform labels.
  return lines.join('\n')
    .replace('[FootNation sur iPhone et iPad](https://flex-web.fr/realisations/footnation/)', '[FootNation sur iPhone, iPad et Android](https://flex-web.fr/realisations/footnation/)')
    .replace('[FootNation for iPhone and iPad](https://flex-web.fr/en/case-studies/footnation/)', '[FootNation for iPhone, iPad and Android](https://flex-web.fr/en/case-studies/footnation/)');
}
