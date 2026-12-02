import assert from 'node:assert/strict';
import test from 'node:test';
import {filePath, sha, site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {edgeFolder} from '../redesign/contact/delta.mjs';
import {applyOfferAlternatesDelta, verifyOfferAlternatesBytes} from './offer-alternates-release.mjs';
import {ensureOfferAlternates, offerLanguagePairs} from './offer-alternates.mjs';
import {ensureOfferReferrals, referralAssets} from './offer-referrals.mjs';

function fixture() {
  const edge = 'c'.repeat(64);
  const original = {};
  const candidate = {};
  const changes = {};
  for (const {fr} of offerLanguagePairs) {
    const path = filePath(fr);
    const html = '<!doctype html><html lang="fr"><head><link rel="canonical" href="https://flex-web.fr' +
      fr + '"></head><body><h1>Offre</h1></body></html>';
    original[path] = Buffer.from(html);
    candidate[path] = Buffer.from(ensureOfferReferrals(ensureOfferAlternates(html, fr), fr));
    changes[path] = {from: sha(original[path]), to: sha(candidate[path])};
  }
  const always = Object.fromEntries(['/index.html', '/sitemap.xml', '/demarrer/index.html',
    edgeFolder + 'manifest.json', edgeFolder + edge + '.eszip'].map(path => [path, sha(path)]));
  for (const [path, hash] of Object.entries(referralAssets)) always[path.toLowerCase()] = hash;
  const manifest = side => ({...always, ...Object.fromEntries(Object.entries(changes).map(([path, hashes]) => [path, hashes[side]]))});
  const source = manifest('from');
  const expected = manifest('to');
  const receipt = {site, base:'a'.repeat(24), before:digestOf(source), after:digestOf(expected), edge, changes};
  return {source, expected, receipt, original, candidate};
}

test('the inventory updates exactly the three existing French offers and reproduces their raw Netlify bytes', async () => {
  const {source, expected, receipt, original, candidate} = fixture();
  assert.deepEqual(applyOfferAlternatesDelta(source, receipt), expected);
  await verifyOfferAlternatesBytes(receipt, path => original[path], path => candidate[path]);
});

test('rejects duplicate deployments with a different base, an extra page or a missing mandatory offer', () => {
  for (const mutate of [
    r => {r.before = '0'.repeat(40);},
    r => {r.changes['/demarrer/index.html'] = r.changes['/pricing/index.html'];},
    r => {delete r.changes['/pricing/index.html'];},
    r => {r.changes['/pricing/index.html'].from = 'e'.repeat(40);},
    r => {r.after = '0'.repeat(40);},
  ]) {
    const {source, receipt} = fixture();
    mutate(receipt);
    assert.throws(() => applyOfferAlternatesDelta(source, receipt));
  }
});

test('rejects unrelated HTML edits even with fresh hashes and a valid reciprocal head', async () => {
  const {receipt, original, candidate} = fixture();
  const path = '/pricing/index.html';
  candidate[path] = Buffer.from(candidate[path].toString().replace('<h1>Offre</h1>', '<h1>Autre prix</h1>'));
  const check = () => verifyOfferAlternatesBytes(receipt, p => original[p], p => candidate[p]);
  await assert.rejects(check, /Unapproved content/);
  receipt.changes[path].to = sha(candidate[path]);
  await assert.rejects(check);
});

test('both existing measurement modules must retain the approved hash before and after the patch', () => {
  for (const [path, hash] of Object.entries(referralAssets)) {
    const {source, expected, receipt} = fixture();
    assert.equal(applyOfferAlternatesDelta(source, receipt)[path.toLowerCase()], hash);
    for (const invalid of [undefined, 'a'.repeat(40)]) {
      if (invalid) source[path.toLowerCase()] = expected[path.toLowerCase()] = invalid;
      else {
        delete source[path.toLowerCase()];
        delete expected[path.toLowerCase()];
      }
      receipt.before = digestOf(source);
      receipt.after = digestOf(expected);
      assert.throws(() => applyOfferAlternatesDelta(source, receipt), /measurement asset/);
    }
  }
});

test('missing referral entry on either target or a new script on automation cannot pass an immutable release check', async () => {
  for (const {fr} of offerLanguagePairs) {
    const {receipt, original, candidate} = fixture();
    const path = filePath(fr);
    const headOnly = ensureOfferAlternates(original[path].toString(), fr);
    candidate[path] = Buffer.from(fr === '/automatisation-ia/'
      ? headOnly.replace('</head>', '<script src="/other.js"></script></head>')
      : headOnly);
    receipt.changes[path].to = sha(candidate[path]);
    await assert.rejects(() => verifyOfferAlternatesBytes(receipt, p => original[p], p => candidate[p]));
  }
});
