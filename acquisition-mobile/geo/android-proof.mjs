import assert from 'node:assert/strict';
import {parse} from 'parse5';
import {androidProofDate, androidProofFor, androidProofRoutes, renderAndroidProof} from '../src/data/android-proof.mjs';

export {androidProofRoutes};

const attr = (node, name) => node.attrs?.find(entry => entry.name === name)?.value;
const hasClass = (node, name) => (attr(node, 'class') ?? '').split(/\s+/).includes(name);
const text = node => node.value ?? (node.childNodes ?? []).map(text).join('');
const isAppleListing = href => /^https:\/\/apps\.apple\.com\/[a-z]{2}\/app\/[^/?#]+\/id6803557829(?:\?|$)/.test(href ?? '');
const proofMarker = 'data-footnation-android-proof';

function find(node, predicate, result = []) {
  if (predicate(node)) result.push(node);
  for (const child of node.childNodes ?? []) find(child, predicate, result);
  return result;
}

function only(items, label) {
  assert.equal(items.length, 1, label);
  return items[0];
}

function addSources(existing, ...newValues) {
  const values = Array.isArray(existing) ? existing : existing === undefined ? [] : [existing];
  return [...new Set([...values, ...newValues])];
}

// Keep the bytes from the archived deployment, including islands, consent and forms.
// Only splice into the identified proof, visible revision and, for case studies, the article record.
export function applyAndroidProof(html, route) {
  const proof = androidProofFor(route);
  assert.ok(proof, 'Unexpected Android proof route: ' + route);
  const doc = parse(html, {sourceCodeLocationInfo:true});
  const canonical = only(find(doc, n => n.tagName === 'link' && attr(n, 'rel') === 'canonical'), 'Canonical on ' + route);
  assert.equal(attr(canonical, 'href'), 'https://flex-web.fr' + route);
  const root = only(find(doc, n => n.tagName === 'html'), 'Document element');
  assert.equal(attr(root, 'lang'), proof.lang);
  const main = only(find(doc, n => n.tagName === 'main'), 'Main on ' + route);
  const edits = [];
  const insert = (offset, markup) => edits.push([offset, offset, markup]);
  function replaceInner(node, value) {
    const loc = node.sourceCodeLocation;
    edits.push([loc.startTag.endOffset, loc.endTag.startOffset, value]);
  }
  const caseRoute = proof.lang === 'fr' ? '/realisations/footnation/' : '/en/case-studies/footnation/';
  const hub = ['/creation-application-mobile/', '/en/applications/'].includes(route);
  const dateClass = route === caseRoute ? 'date' : route === '/creation-application-mobile/' ? 'offer-note' : 'review';
  const revision = only(find(main, n => n.tagName === 'time' && hasClass(n.parentNode, dateClass)), 'Visible revision on ' + route);
  const oldDate = attr(revision, 'datetime');
  assert.match(oldDate ?? '', /^\d{4}-\d{2}-\d{2}$/);
  if (oldDate < androidProofDate) {
    const {startOffset,endOffset} = revision.sourceCodeLocation.attrs.datetime;
    edits.push([startOffset, endOffset, 'datetime="' + androidProofDate + '"']);
    replaceInner(revision, new Intl.DateTimeFormat(proof.lang === 'fr' ? 'fr-FR' : 'en-GB',
      {dateStyle:'long', timeZone:'UTC'}).format(new Date(androidProofDate)));
  }
  let container, preceding;
  if (route === caseRoute) {
    container = only(find(main, n => n.tagName === 'section' && hasClass(n, 'stores')), 'FootNation storefronts');
    preceding = only(find(container, n => n.tagName === 'ul'), 'Apple storefront list');
    const stores = find(preceding, n => n.tagName === 'a');
    assert.ok(stores.length && stores.every(n => isAppleListing(attr(n, 'href'))), 'Unexpected storefront in the Apple list');
    const label = proof.appleLabel;
    const labels = container.childNodes.filter(n => n.tagName === 'p' && text(n).trim() === label);
    if (!labels.length) insert(preceding.sourceCodeLocation.startOffset, '<p>' + label + '</p>');
    else assert.ok(only(labels, 'Apple label').sourceCodeLocation.endOffset <= preceding.sourceCodeLocation.startOffset);

    const article = only(find(doc, n => n.tagName === 'script' && attr(n, 'type') === 'application/ld+json')
      .flatMap(script => {
        const data = JSON.parse(text(script));
        return (data['@graph'] ?? [data]).filter(item => item['@type'] === 'Article').map(entity => ({script,data,entity}));
      }), 'FootNation Article');
    const {entity, data, script} = article;
    assert.equal(entity['@id'], 'https://flex-web.fr' + route + '#article');
    const app = entity.about;
    assert.equal(app?.['@type'], 'MobileApplication');
    assert.equal(app.name, 'FootNation');
    assert.ok(isAppleListing(app.url));
    assert.equal(oldDate, entity.dateModified, 'The article and visible review date disagree');
    const original = JSON.stringify(data);
    if (oldDate < androidProofDate) entity.dateModified = androidProofDate;
    entity.citation = addSources(entity.citation, app.url, proof.href);
    const platforms = Array.isArray(app.operatingSystem) ? app.operatingSystem : app.operatingSystem.split(/,\s*/);
    assert.ok(platforms.includes('iOS') && platforms.includes('iPadOS'), 'Apple platforms missing');
    app.operatingSystem = addSources(platforms, 'Android');
    app.downloadUrl = addSources(app.downloadUrl, app.url, proof.href);
    if (original !== JSON.stringify(data)) replaceInner(script, JSON.stringify(data).replaceAll('<', '\\u003c'));
  } else if (hub) {
    preceding = only(find(main, n => n.tagName === 'p' && hasClass(n, 'fw-price-proof')), 'FootNation proof in mobile pricing');
    assert.ok(find(preceding, n => n.tagName === 'a' && isAppleListing(attr(n, 'href'))).length, 'Missing Apple source');
    container = preceding.parentNode;
  } else {
    container = only(find(main, n => n.tagName === 'section' && hasClass(n, 'case')), 'FootNation case block');
    preceding = only(container.childNodes.filter(n => n.tagName === 'a' && attr(n, 'href') === caseRoute), 'FootNation case link');
  }
  const existing = find(doc, n => attr(n, proofMarker) !== undefined);
  if (existing.length) {
    const block = only(existing, 'Android proof block');
    assert.equal(block.tagName, 'p');
    assert.equal(block.parentNode, container, 'Android proof outside the FootNation block');
    assert.ok(block.sourceCodeLocation.startOffset >= preceding.sourceCodeLocation.endOffset);
    const link = only(find(block, n => n.tagName === 'a'), 'Google Play link');
    assert.equal(attr(link, 'href'), proof.href);
    assert.equal(text(block).trim(), proof.text + ' ' + proof.label);
  } else {
    assert.equal(find(main, n => n.tagName === 'a' && attr(n, 'href') === proof.href).length, 0,
      'An unmarked Android proof already exists on ' + route);
    insert(preceding.sourceCodeLocation.endOffset, renderAndroidProof(route));
  }
  for (const [start, end, value] of edits.sort((a,b) => b[0] - a[0])) {
    html = html.slice(0, start) + value + html.slice(end);
  }
  return html;
}
