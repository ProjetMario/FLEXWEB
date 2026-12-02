import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {parse} from 'parse5';
import {regionalMobileQuote, regionalMobileRoutes} from './regional-mobile-offers.mjs';

// Netlify exposes lower-case paths in its manifest. The archived Astro HTML retains the original casing.
export const regionalNavigationSourcePath = '/_astro/navigation.le17ow59.js';
const sourceDigest = 'e68bdf1d05a754e1f7ebb37f8a1cf2536df6745913d4f3ef5b517c52f7869c05';
const assetDigest = '0f8f4e0976b2fdc9f595e014f20e8c76fda66b737084641f19fcd4b8348a7ee4';
export const regionalNavigationAssetPath = '/_astro/navigation-mobile-local.' + assetDigest.slice(0, 16) + '.js';
const oldQuote = '/demarrer/?service=automation';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export function prepareRegionalNavigationAsset(sourceBytes) {
  return prepareArchivedQuoteAsset(sourceBytes, regionalMobileQuote, regionalNavigationAssetPath, assetDigest);
}

export function prepareArchivedQuoteAsset(sourceBytes, target, path, digest) {
  const input = Buffer.from(sourceBytes);
  assert.equal(sha256(input), sourceDigest, 'The deployed navigation bundle has changed');
  const source = input.toString('utf8');
  const oldAttribute = 'href:' + JSON.stringify(oldQuote);
  assert.equal(source.split(oldAttribute).length - 1, 2, 'Expected one desktop and one mobile quote link');
  const bytes = Buffer.from(source.replaceAll(oldAttribute, 'href:' + JSON.stringify(target)));
  assert.equal(sha256(bytes), digest, 'Unexpected navigation output');
  return {path, bytes};
}

const attr = (node, name) => node.attrs?.find(attribute => attribute.name === name)?.value;
function oneElement(root, predicate, label) {
  const found = [];
  function visit(node) {
    if (node.tagName && predicate(node)) found.push(node);
    for (const child of node.childNodes ?? []) visit(child);
  }
  visit(root);
  assert.equal(found.length, 1, label);
  return found[0];
}

export function applyRegionalMobileNavigation(html, route, assetPath) {
  if (!regionalMobileRoutes.includes(route)) return html;
  assert.equal(assetPath, regionalNavigationAssetPath, 'Unknown navigation bundle');
  return applyArchivedQuoteNavigation(html, route, regionalMobileQuote, assetPath);
}

export function applyArchivedQuoteNavigation(html, route, target, assetPath) {
  const document = parse(html, {sourceCodeLocationInfo:true});
  const canonical = oneElement(document, n => n.tagName === 'link' && attr(n, 'rel') === 'canonical', 'Page canonical');
  assert.equal(attr(canonical, 'href'), 'https://flex-web.fr' + route, 'Wrong local page');
  const island = oneElement(document, n => n.tagName === 'astro-island' &&
    [regionalNavigationSourcePath, assetPath].includes(attr(n, 'component-url')?.toLowerCase()), 'Archived navigation island');
  assert.equal(attr(island, 'component-export'), 'default');
  assert.equal(attr(island, 'client'), 'load');
  const nav = oneElement(island, n => n.tagName === 'nav', 'Server-rendered navigation');
  const quote = oneElement(nav, n => n.tagName === 'a' && [oldQuote, target].includes(attr(n, 'href')), 'Navigation quote');
  const updated = attr(island, 'component-url') === assetPath;
  assert.equal(attr(quote, 'href'), updated ? target : oldQuote, 'Inconsistent HTML and hydration bundle');
  if (updated) return html;

  // Change only these two attributes. Keep all other islands, props, route links and original bytes.
  const link = quote.sourceCodeLocation.attrs.href;
  const component = island.sourceCodeLocation.attrs['component-url'];
  return html.slice(0, component.startOffset) + 'component-url="' + assetPath + '"' +
    html.slice(component.endOffset, link.startOffset) + 'href="' + target + '"' + html.slice(link.endOffset);
}
