import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readSite} from '../redesign/contact/delta.mjs';
import {runIndexNow} from '../../scripts/seo/indexnow-submit.mjs';
import * as assistant from './release.mjs';
import * as android from '../geo/android-proof-release.mjs';
import {androidProofRoutes} from '../src/data/android-proof.mjs';
import * as discovery from '../geo/quote-discovery-release.mjs';
import {quoteDiscoveryRoutes} from '../geo/quote-discovery.mjs';
import {assistantRoutes} from './ui.mjs';

assert.equal(process.env.GITHUB_REF, 'refs/heads/main');
assert.equal(process.env.GITHUB_EVENT_NAME, 'workflow_dispatch');
assert.equal(process.env.GITHUB_REPOSITORY?.toLowerCase(), 'projetmario/flexweb');
const scope = process.env.VERIFIED_SCOPE || 'assistant-offre';
const scopes = new Map([
  ['assistant-offre', {release: assistant, routes: [...assistantRoutes]}],
  ['android-proof', {release: android, routes: androidProofRoutes}],
  ['quote-discovery', {release: discovery, routes: quoteDiscoveryRoutes}],
]);
assert.ok(scopes.has(scope));
const {release: {receiptFile, titlePrefix}, routes: allowed} = scopes.get(scope);
const receipt = JSON.parse(await readFile(receiptFile, 'utf8'));
assert.equal(process.env.APPROVED_PREVIEW, receipt.preview);
const live = (await readSite()).published_deploy;
const isCurrent = async () => {
  const active = (await readSite()).published_deploy;
  return active.id === live.id && active.id !== receipt.base &&
    active.title === titlePrefix + receipt.after && active.locked === true;
};
assert.ok(await isCurrent(), 'La production certifiée doit être active');
const routes = allowed.filter(route => Object.hasOwn(receipt.changes, route + 'index.html'));
assert.ok(routes.length > 0 && routes.length <= allowed.length);
const publication = {status:'deployed', productionVerified:true, codeCommit:process.env.GITHUB_SHA,
  deployId:live.id, previousDeployId:receipt.base};
const report = await runIndexNow({verifiedDelta:{publication, routes, isCurrent}});
console.log(JSON.stringify({status:report.status, submitted:report.submitted, skipped:report.skipped, error:report.error}));
if (report.error || report.skipped.some(entry => !['ALREADY_NOTIFIED', 'CONTENT_UNCHANGED'].includes(entry.reason))) process.exitCode = 1;
