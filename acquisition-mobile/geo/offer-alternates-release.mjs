import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {rawFile} from '../catalogue/netlify.mjs';
import {filePath, sha, site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {edgeFolder, readSite} from '../redesign/contact/delta.mjs';
import {prepareStaticDelta} from '../redesign/contact/prepare-static-delta.mjs';
import {ensureOfferAlternates, offerLanguagePairs, verifyOfferAlternates} from './offer-alternates.mjs';
import {ensureOfferReferrals, referralAssets, verifyOfferReferrals} from './offer-referrals.mjs';

export const receiptFile = new URL('./offer-alternates-preview.json', import.meta.url);
export const titlePrefix = 'Variantes linguistiques des offres — ';
const origin = 'https://flex-web.fr';
const frenchPaths = offerLanguagePairs.map(pair => filePath(pair.fr));
const manifestPath = edgeFolder + 'manifest.json';

export function applyOfferAlternatesDelta(source, receipt) {
  assert.equal(receipt.site, site);
  assert.match(receipt.base, /^[a-f0-9]{24}$/);
  assert.match(receipt.edge, /^[a-f0-9]{64}$/);
  assert.ok(source[manifestPath] && source[edgeFolder + receipt.edge + '.eszip']);
  assert.equal(digestOf(source), receipt.before, 'Unexpected base inventory');
  for (const [path, hash] of Object.entries(referralAssets)) {
    assert.equal(source[path.toLowerCase()], hash, 'Unexpected measurement asset: ' + path);
  }
  assert.deepEqual(Object.keys(receipt.changes).sort(), [...frenchPaths].sort(), 'Expected exactly the French offer pages');
  const files = {...source};
  for (const [path, {from, to}] of Object.entries(receipt.changes)) {
    assert.match(from, /^[a-f0-9]{40}$/);
    assert.equal(source[path], from, path);
    assert.match(to, /^[a-f0-9]{40}$/);
    assert.notEqual(from, to, path);
    files[path] = to;
  }
  assert.equal(digestOf(files), receipt.after, 'Unexpected output inventory');
  return files;
}

function render(original, route) {
  const html = original.toString('utf8');
  assert.ok(Buffer.from(html).equals(original), 'Unexpected HTML encoding for ' + route);
  const updated = ensureOfferReferrals(ensureOfferAlternates(html, route), route);
  verifyOfferAlternates(updated, route);
  verifyOfferReferrals(updated, route);
  return Buffer.from(updated);
}

// Validate the deployed object against the permitted transformation of the
// immutable base bytes. A well-formed alternate in arbitrary HTML is insufficient.
export async function verifyOfferAlternatesBytes(receipt, readBase, readCandidate) {
  await Promise.all(offerLanguagePairs.map(async ({fr}) => {
    const path = filePath(fr);
    const [original, candidate] = await Promise.all([readBase(path), readCandidate(path)]);
    const expected = render(original, fr);
    assert.deepEqual(receipt.changes[path], {from: sha(original), to: sha(expected)}, path);
    assert.ok(!expected.equals(original), 'No change to ' + path);
    assert.ok(expected.equals(candidate), 'Unapproved content in ' + path);
  }));
}

export async function checkOfferAlternatesPages(host, files, receipt) {
  assert.match(receipt.preview, /^[a-f0-9]{24}$/);
  const previewHost = 'https://' + receipt.preview + '--flex-webb.netlify.app';
  assert.ok(host === previewHost || host === origin);
  let candidateId = receipt.preview;
  if (host === origin) {
    const live = (await readSite()).published_deploy;
    assert.equal(live.title, titlePrefix + receipt.after, 'Another release is active');
    candidateId = live.id;
  }
  await verifyOfferAlternatesBytes(receipt, path => rawFile(receipt.base, path), path => rawFile(candidateId, path));
  for (const path of frenchPaths) assert.equal(files[path], receipt.changes[path].to, path);
  await Promise.all(Object.entries(referralAssets).map(async ([path, hash]) => {
    assert.equal(files[path.toLowerCase()], hash, path);
    const response = await fetch(host + path, {redirect:'error', signal:AbortSignal.timeout(30000)});
    assert.equal(response.status, 200, path);
    assert.equal(sha(Buffer.from(await response.arrayBuffer())), hash, 'Unexpected published measurement asset: ' + path);
  }));
  await Promise.all(offerLanguagePairs.flatMap(({fr, en}) => [fr, en]).map(async route => {
    const response = await fetch(host + route, {redirect:'error', signal:AbortSignal.timeout(30000)});
    assert.equal(response.status, 200, route);
    assert.match(response.headers.get('content-type') ?? '', /^text\/html\b/i, route);
    if (host === origin) assert.doesNotMatch(response.headers.get('x-robots-tag') ?? '', /\b(noindex|none)\b/i, route);
    const html = await response.text();
    verifyOfferAlternates(html, route);
    if (!route.startsWith('/en/')) verifyOfferReferrals(html, route);
  }));
}

async function compose(readOriginal) {
  const blobs = new Map();
  for (const {fr, en} of offerLanguagePairs) {
    const path = filePath(fr);
    const [original, english] = await Promise.all([readOriginal(path), readOriginal(filePath(en))]);
    verifyOfferAlternates(english.toString(), en);
    blobs.set(path, render(original, fr));
  }
  return blobs;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  assert.ok(['--prepare', '--dry-run'].includes(process.argv[2]));
  await prepareStaticDelta({baseId:process.argv[3], dryRun:process.argv[2] === '--dry-run', compose,
    applyDelta:applyOfferAlternatesDelta, checkPages:checkOfferAlternatesPages, receiptFile, titlePrefix});
}
