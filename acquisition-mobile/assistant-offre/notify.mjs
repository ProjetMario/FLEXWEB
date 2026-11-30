import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readSite} from '../redesign/contact/delta.mjs';
import {runIndexNow} from '../../scripts/seo/indexnow-submit.mjs';
import {receiptFile, titlePrefix} from './release.mjs';
import {assistantRoutes} from './ui.mjs';

assert.equal(process.env.GITHUB_REF, 'refs/heads/main');
assert.equal(process.env.GITHUB_EVENT_NAME, 'workflow_dispatch');
assert.equal(process.env.GITHUB_REPOSITORY?.toLowerCase(), 'projetmario/flexweb');
const receipt = JSON.parse(await readFile(receiptFile, 'utf8'));
assert.equal(process.env.APPROVED_PREVIEW, receipt.preview);
const live = (await readSite()).published_deploy;
const isCurrent = async () => {
  const active = (await readSite()).published_deploy;
  return active.id === live.id && active.id !== receipt.base &&
    active.title === titlePrefix + receipt.after && active.locked === true;
};
assert.ok(await isCurrent(), 'La production certifiée doit être active');
const routes = [...assistantRoutes].filter(route => Object.hasOwn(receipt.changes, route + 'index.html'));
assert.ok(routes.length > 0 && routes.length <= 6);
const publication = {status:'deployed', productionVerified:true, codeCommit:process.env.GITHUB_SHA,
  deployId:live.id, previousDeployId:receipt.base};
const report = await runIndexNow({verifiedDelta:{publication, routes, isCurrent}});
console.log(JSON.stringify({status:report.status, submitted:report.submitted, skipped:report.skipped, error:report.error}));
if (report.error || report.skipped.some(entry => !['ALREADY_NOTIFIED', 'CONTENT_UNCHANGED'].includes(entry.reason))) process.exitCode = 1;
