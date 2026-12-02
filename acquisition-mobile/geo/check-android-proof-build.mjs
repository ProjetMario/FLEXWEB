import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {ORIGIN, pageFingerprint, priorityRoutes} from '../../scripts/seo/indexnow-submit.mjs';
import {androidProofRoutes, applyAndroidProof} from './android-proof.mjs';

const [directory] = process.argv.slice(2);
assert.ok(directory, 'Pass the output directory from the mobile Astro build');
const routes = androidProofRoutes.filter(route => !priorityRoutes.has(route));
assert.deepEqual([...routes].sort(), [
  '/applications/belgique-francophone/', '/applications/suisse-romande/',
  '/en/case-studies/footnation/', '/realisations/footnation/',
]);
for (const route of routes) {
  const html = await readFile(join(directory, route, 'index.html'), 'utf8');
  pageFingerprint(html, ORIGIN + route);
  assert.equal(applyAndroidProof(html, route), html, route);
}
console.log('Verified four canonical pages in the mobile Astro build');
