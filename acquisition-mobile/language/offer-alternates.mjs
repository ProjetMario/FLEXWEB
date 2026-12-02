import assert from 'node:assert/strict';
import {parse} from 'parse5';
import {websiteLanguagePair, automationLanguagePair, pricingLanguagePair} from '../../src/data/geo/offer-language-pairs.mjs';

export const offerLanguagePairs = [websiteLanguagePair, automationLanguagePair, pricingLanguagePair];
const origin = 'https://flex-web.fr';

function inspect(html, route) {
  const pair = offerLanguagePairs.find(pair => pair.fr === route || pair.en === route);
  assert.ok(pair, 'Route sans paire d’offre autorisée : ' + route);
  const lang = pair.fr === route ? 'fr' : 'en';
  const expected = new Map(Object.entries({...pair, 'x-default': pair.fr}));
  const attr = (node, name) => node.attrs.find(attribute => attribute.name === name)?.value;
  const duplicateAttrs = [];
  const doc = parse(html, {sourceCodeLocationInfo:true, onParseError(error) {
    if (error.code === 'duplicate-attribute') duplicateAttrs.push(error.startOffset);
  }});
  const root = doc.childNodes.find(node => node.tagName === 'html');
  const head = root?.childNodes.find(node => node.tagName === 'head');
  assert.ok(root?.sourceCodeLocation?.startTag && head?.sourceCodeLocation?.startTag && head?.sourceCodeLocation?.endTag,
    'En-tête HTML explicite requis : ' + route);
  function checkAttributes(node) {
    const {startOffset,endOffset} = node.sourceCodeLocation.startTag;
    assert.ok(!duplicateAttrs.some(offset => offset >= startOffset && offset < endOffset), 'Attribut HTML dupliqué : ' + route);
  }
  checkAttributes(root);
  assert.equal(attr(root,'lang'), lang, 'Langue du document inattendue : ' + route);

  const present = new Set();
  let canonicals = 0;
  function checkLinks(node) {
    if (node.tagName === 'link') {
      const rel = (attr(node,'rel') || '').toLowerCase().split(/\s+/).filter(Boolean);
      const locale = attr(node,'hreflang');
      if (rel.includes('canonical') || locale !== undefined) {
        assert.ok(node.parentNode === head, 'Balise de référencement hors du head : ' + route);
        checkAttributes(node);
        const href = attr(node,'href');
        if (rel.includes('canonical')) {
          assert.deepEqual(rel, ['canonical']);
          assert.equal(locale, undefined);
          assert.equal(href, origin + route, 'Canonique différente : ' + route);
          canonicals++;
        } else {
          assert.deepEqual(rel, ['alternate']);
          assert.ok(expected.has(locale), 'Langue alternative inattendue : ' + locale);
          assert.ok(!present.has(locale), 'Langue alternative dupliquée : ' + locale);
          assert.equal(href, origin + expected.get(locale), 'Destination alternative différente : ' + locale);
          assert.ok(!attr(node,'media') && (!attr(node,'type') || attr(node,'type') === 'text/html'), 'Lien de langue conditionnel : ' + locale);
          present.add(locale);
        }
      }
    }
    for (const child of node.childNodes ?? []) checkLinks(child);
  }
  checkLinks(root);
  assert.equal(canonicals, 1, 'Une seule canonique requise : ' + route);
  return {lang, headEnd:head.sourceCodeLocation.endTag.startOffset, missing:[...expected].filter(([locale]) => !present.has(locale))};
}

export function verifyOfferAlternates(html, route) {
  assert.deepEqual(inspect(html, route).missing, [], 'Liens de langue manquants : ' + route);
}

export function ensureOfferAlternates(html, route) {
  const {lang, headEnd, missing} = inspect(html, route);
  if (!missing.length) return html;
  assert.equal(lang, 'fr', 'Liens de langue manquants sur la contrepartie anglaise : ' + route);
  const markup = missing.map(([locale, path]) => '<link rel="alternate" hreflang="' + locale + '" href="' + origin + path + '">').join('');
  return html.slice(0, headEnd) + markup + html.slice(headEnd);
}
