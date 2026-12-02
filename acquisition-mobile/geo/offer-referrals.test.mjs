import assert from 'node:assert/strict';
import test from 'node:test';
import {ensureOfferReferrals, referralAssets, verifyOfferReferrals} from './offer-referrals.mjs';

const path = '/pricing/';
const [entry, dependency] = Object.keys(referralAssets);
const tag = '<script type="module" src="' + entry + '"></script>';
const head = (route, extra = '') => '<!doctype html><html lang="fr"><head><link rel="canonical" href="https://flex-web.fr' + route +
  '"><title>Tarifs</title>' + extra + '</head><body><h1>Tarifs</h1></body></html>';

test('adds only the existing mobile module to the two French offers and is idempotent', () => {
  for (const route of ['/creation-site-internet/', path]) {
    const source = head(route);
    assert.throws(() => verifyOfferReferrals(source, route));
    const fixed = ensureOfferReferrals(source, route);
    assert.equal(fixed, source.replace('</head>',tag + '</head>'));
    assert.equal(ensureOfferReferrals(fixed, route), fixed);
    verifyOfferReferrals(fixed, route);
  }
  assert.equal(Object.keys(referralAssets).length,2);
  assert.match(dependency, /^\/mobile-assets\/acquisition\..*\.js$/);
  for (const hash of Object.values(referralAssets)) assert.match(hash, /^[a-f0-9]{40}$/);
});

test('other pages, including automation and forms, retain every byte', () => {
  for (const route of ['/automatisation-ia/', '/demarrer/', '/', '/en/pricing/']) {
    const source = head(route);
    assert.equal(ensureOfferReferrals(source, route), source);
    verifyOfferReferrals(source, route);
  }
});

test('refuses other trackers, duplicate or disabled modules, unexpected canonicals and bases', () => {
  for (const extra of [
    tag + tag,
    tag.replace('type="module"', 'type="module" type="text/plain"'),
    tag.replace('type="module"', 'type="text/plain"'),
    tag.replace('type="module"', 'type="module" nomodule'),
    tag.replace(entry,dependency),
    tag.replace(entry,'/_astro/Acquisition.astro_astro_type_script_index_0_lang.CxZlQFfq.js'),
    '<script type="module">gtag("event","ai_referral",{});</script>',
    '<base href="https://example.invalid/">',
  ]) {
    assert.throws(() => ensureOfferReferrals(head(path, extra), path));
  }
  assert.throws(() => ensureOfferReferrals(head('/contact/'),path));
  assert.throws(() => ensureOfferReferrals(head(path).replace('lang="fr"','lang="en"'),path));
});
