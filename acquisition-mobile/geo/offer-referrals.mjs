import assert from 'node:assert/strict';
import {parse} from 'parse5';

const routes = new Set(['/creation-site-internet/', '/pricing/']);
const origin = 'https://flex-web.fr';
const referralEntry = '/mobile-assets/Acquisition.astro_astro_type_script_index_0_lang.DUKXL9vO.js';

// These are the deployed ESM entry point and its only import. Both are already
// used on the mobile offer. The similarly named EN bundle also rewrites the footer.
export const referralAssets = Object.freeze({
  [referralEntry]: 'f610cb47c2dbbc57f2c91e14f001a39ea9029a92',
  '/mobile-assets/acquisition.BVOHewS0.js': '72d0172f43940689c7b0344425d738244254f87e',
});

const acquisition = {
  entry: referralEntry, source: /acquisition/i,
  inline: /ai_referral|flexweb-acquisition-v1|captureAcquisition|acquisition[.][^/\s"']+[.]js/i,
};

function inspect(html, route, metric) {
  const duplicates = [];
  const doc = parse(html, {sourceCodeLocationInfo:true, onParseError(error) {
    if (error.code === 'duplicate-attribute') duplicates.push(error.startOffset);
  }});
  const root = doc.childNodes.find(node => node.tagName === 'html');
  const head = root?.childNodes.find(node => node.tagName === 'head');
  assert.ok(head?.sourceCodeLocation?.endTag, 'En-tête HTML explicite requis pour la mesure IA : ' + route);
  const attr = (node, name) => node.attrs.find(a => a.name === name)?.value;
  assert.equal(attr(root,'lang'), 'fr', 'Page française attendue');
  let canonicals = 0;
  let entries = 0;
  function walk(node) {
    if (node.tagName === 'base' && attr(node,'href') !== undefined) throw Error('Base HTML inattendue : ' + route);
    if (node.tagName === 'link' && (attr(node,'rel') || '').toLowerCase().split(/\s+/).includes('canonical')) {
      assert.equal(node.parentNode, head);
      assert.equal(attr(node,'href'), origin + route);
      canonicals++;
    }
    if (node.tagName === 'script') {
      const src = attr(node,'src') || '';
      const inline = node.childNodes.map(child => child.value || '').join('');
      if (metric.source.test(src) || metric.inline.test(inline)) {
        const {startOffset, endOffset} = node.sourceCodeLocation.startTag;
        assert.ok(!duplicates.some(i => i >= startOffset && i < endOffset), 'Attribut de mesure dupliqué : ' + route);
        assert.equal(src, metric.entry, 'Intégration de mesure inconnue : ' + route);
        assert.equal(attr(node,'type'), 'module');
        assert.equal(inline.trim(), '');
        assert.ok(!node.attrs.some(a => !['src','type'].includes(a.name)), 'Attribut de mesure non vérifié : ' + route);
        entries++;
      }
    }
    for (const child of node.childNodes || []) walk(child);
  }
  walk(root);
  assert.equal(canonicals, 1, 'Une seule canonique requise pour la mesure IA : ' + route);
  assert.ok(entries <= 1, 'Module de mesure IA dupliqué : ' + route);
  return {entries, headEnd:head.sourceCodeLocation.endTag.startOffset};
}

export function ensureMetricModule(html, route, metric = acquisition) {
  const {entries, headEnd} = inspect(html, route, metric);
  if (entries) return html;
  const tag = '<script type="module" src="' + metric.entry + '"></script>';
  return html.slice(0, headEnd) + tag + html.slice(headEnd);
}

export function ensureOfferReferrals(html, route) {
  return routes.has(route) ? ensureMetricModule(html, route) : html;
}

export function verifyOfferReferrals(html, route) {
  if (routes.has(route)) assert.equal(inspect(html, route, acquisition).entries, 1, 'Module de mesure IA manquant : ' + route);
}
