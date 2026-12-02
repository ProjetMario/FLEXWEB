import test from 'node:test';
import assert from 'node:assert/strict';
import {offerLanguagePairs, ensureOfferAlternates, verifyOfferAlternates} from './offer-alternates.mjs';

const origin = 'https://flex-web.fr';
const alternates = pair => Object.entries({...pair, 'x-default':pair.fr}).map(([lang,path]) =>
  '<link rel="alternate" hreflang="' + lang + '" href="' + origin + path + '">');
const documentFor = (pair, lang, links = '') => '<!doctype html><html lang="' + lang + '"><head><title>Offre</title>' +
  '<link rel="canonical" href="' + origin + pair[lang] + '"><link rel="alternate" type="text/plain" href="/llms.txt">' + links +
  '</head><body><a hreflang="en" href="/en/">English</a><!-- <link rel="alternate" hreflang="en"> --></body></html>';

for (const pair of offerLanguagePairs) {
  test('Ajout ciblé et idempotent des langues de ' + pair.fr, () => {
    const links = alternates(pair);
    for (const existing of [[], [links[0]], [links[2], links[1]], links]) {
      const html = documentFor(pair, 'fr', existing.join(''));
      const wanted = links.filter(link => !existing.includes(link)).join('');
      const result = ensureOfferAlternates(html, pair.fr);
      assert.equal(result, html.replace('</head>', wanted + '</head>'));
      assert.equal(ensureOfferAlternates(result, pair.fr), result);
      verifyOfferAlternates(result, pair.fr);
    }
  });
  test('Vérification seule de ' + pair.en, () => {
    const english = documentFor(pair, 'en', alternates(pair).join(''));
    verifyOfferAlternates(english, pair.en);
    assert.equal(ensureOfferAlternates(english, pair.en), english);
    const incomplete = documentFor(pair, 'en', alternates(pair)[1]);
    assert.throws(() => verifyOfferAlternates(incomplete, pair.en));
    assert.throws(() => ensureOfferAlternates(incomplete, pair.en));
  });
}

test('Refus des destinations, langues et canoniques ambiguës', () => {
  const pair = offerLanguagePairs[0];
  const [fr, en] = alternates(pair);
  const html = documentFor(pair, 'fr', fr + en);
  for (const invalid of [
    html.replace('<html lang="fr">','<html lang="en">'),
    html.replace('<html lang="fr">','<html lang="fr" lang="en">'),
    html.replace('rel="canonical"', 'rel="other"'),
    html.replace('</head>', '<link rel="canonical" href="' + origin + pair.fr + '"></head>'),
    html.replace('href="' + origin + pair.fr + '"','href="' + origin + pair.en + '"'),
    html.replace(en, en + en), html.replace(en, en.replace('hreflang="en"', 'hreflang="de"')),
    html.replace(en, en.replace(origin, 'https://example.net')),
    html.replace(en, en.replace('rel="alternate"', 'rel="alternate" media="print"')),
    html.replace(en, en.replace('rel="alternate"', 'rel="preload"')),
    html.replace(en, en.replace('hreflang="en"', 'hreflang="en" hreflang="de"')),
    html.replace(en, '').replace('</body>', en + '</body>'),
    html.replace('</head>', ''),
  ]) {
    assert.throws(() => ensureOfferAlternates(invalid, pair.fr));
    assert.throws(() => verifyOfferAlternates(invalid, pair.fr));
  }
  assert.throws(() => ensureOfferAlternates(html, '/'));
  assert.throws(() => ensureOfferAlternates(html, '/demarrer/'));
});
