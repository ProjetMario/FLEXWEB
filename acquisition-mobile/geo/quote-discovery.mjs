import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parse} from 'parse5';
import {escapeHtml} from '../../scripts/cms/content.mjs';

const components = new URL('../redesign/offers/src/components/', import.meta.url);
const offers = {
  '/creation-site-internet/': {
    section: 'preparer-devis-site',
    brief: readFileSync(new URL('website-brief.html', components), 'utf8').trim(),
    service: 'Création de sites web pour les TPE et PME',
    title: 'Création de site web pour TPE et PME dès 299 € TTC | Flex-Web',
    description: 'Depuis Voglans, près de Chambéry, Flex-Web crée des sites vitrines pour les entreprises partout en France. Comparez les formules et demandez un devis gratuit.',
  },
  '/creation-application-mobile/': {
    section: 'preparer-devis-mobile',
    brief: readFileSync(new URL('mobile-brief.html', components), 'utf8').trim(),
    service: 'Création d’applications mobiles iOS et Android sur devis',
    title: 'Création d’applications mobiles iOS et Android sur devis | Flex-Web',
    description: 'Flex-Web développe votre application iOS et Android dès 1 990 € TTC, en Savoie et à distance en France. Découvrez FootNation et demandez un devis pour votre projet.',
  },
};

export const quoteDiscoveryRoutes = Object.keys(offers);
const reviewDate = '2026-12-03';
const attr = (node, key) => node.attrs?.find(entry => entry.name === key)?.value;
const text = node => node.value ?? (node.childNodes ?? []).map(text).join('');

function elements(root) {
  const found = [];
  function visit(node) {
    if (node.tagName) found.push(node);
    for (const child of node.childNodes ?? []) visit(child);
  }
  visit(root);
  return found;
}

function one(nodes, predicate, label) {
  const matches = nodes.filter(predicate);
  assert.equal(matches.length, 1, label);
  return matches[0];
}

// Keep the published islands, consent scripts, prices and language links byte-for-byte.
export function applyQuoteDiscovery(html, route) {
  const offer = offers[route];
  assert.ok(offer, 'Unknown offer ' + route);
  const url = 'https://flex-web.fr' + route;
  const nodes = elements(parse(html, {sourceCodeLocationInfo:true}));
  const main = one(nodes, n => n.tagName === 'main', route);
  const head = one(nodes, n => n.tagName === 'head', 'head').childNodes;
  assert.equal(attr(one(head, n => n.tagName === 'link' && attr(n, 'rel') === 'canonical', 'canonical'), 'href'), url);
  const content = elements(main);
  const faq = one(content, n => n.tagName === 'section' && attr(n, 'id') === 'faq', 'offer FAQ');
  const existing = content.filter(n => attr(n, 'id') === offer.section);
  const edits = [];
  function replace(start, end, value) {
    if (html.slice(start, end) !== value) edits.push({start, end, value});
  }
  function inner(node, value) {
    const loc = node.sourceCodeLocation;
    replace(loc.startTag.endOffset, loc.endTag.startOffset, value);
  }
  assert.ok(existing.length <= 1, 'Duplicate quote brief');
  if (existing.length) {
    assert.equal(existing[0].parentNode, faq.parentNode);
    const {startOffset, endOffset} = existing[0].sourceCodeLocation;
    replace(startOffset, endOffset, offer.brief);
  } else {
    const start = faq.sourceCodeLocation.startOffset;
    replace(start, start, offer.brief + '\n');
  }

  inner(one(head, n => n.tagName === 'title', 'title'), escapeHtml(offer.title));
  for (const key of ['description','og:title','og:description','twitter:title','twitter:description']) {
    const meta = one(head, n => n.tagName === 'meta' && (attr(n, 'property') ?? attr(n, 'name')) === key, key);
    const range = meta.sourceCodeLocation.attrs.content;
    const value = key.endsWith('title') ? offer.title : offer.description;
    replace(range.startOffset, range.endOffset, 'content="' + escapeHtml(value) + '"');
  }
  const types = [];
  for (const script of nodes.filter(n => n.tagName === 'script' && attr(n, 'type') === 'application/ld+json')) {
    const graph = JSON.parse(text(script));
    let changed = false;
    for (const entity of graph['@graph'] ?? [graph]) {
      const type = entity['@type'];
      if (!['WebPage','Service'].includes(type) || entity.url !== url) continue;
      const name = type === 'Service' ? offer.service : offer.title;
      types.push(type);
      if (entity.name === name && entity.description === offer.description) continue;
      entity.name = name;
      entity.description = offer.description;
      changed = true;
    }
    if (changed) inner(script, JSON.stringify(graph).replaceAll('<', '\\u003c'));
  }
  assert.deepEqual(types.sort(), ['Service', 'WebPage']);
  if (route === '/creation-application-mobile/') {
    const revision = one(content, n => n.tagName === 'time' && attr(n.parentNode, 'class') === 'offer-note', 'offer review date');
    if (attr(revision, 'datetime') < reviewDate) {
      const range = revision.sourceCodeLocation.attrs.datetime;
      replace(range.startOffset, range.endOffset, 'datetime="' + reviewDate + '"');
      inner(revision, '3 décembre 2026');
    }
  }
  for (const {start, end, value} of edits.sort((a,b) => b.start - a.start)) {
    html = html.slice(0, start) + value + html.slice(end);
  }
  return html;
}
