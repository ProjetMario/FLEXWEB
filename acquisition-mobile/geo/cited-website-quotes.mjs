import assert from 'node:assert/strict';
import {parse} from 'parse5';
import {priceTiers} from '../src/data/pricing.mjs';
import {
  applyArchivedQuoteNavigation, prepareArchivedQuoteAsset, regionalNavigationSourcePath,
} from './regional-mobile-navigation.mjs';
import {
  territorialWebsiteRoutes, websiteQuote, websiteTiers, websiteTierQuote, websiteDrawerStyle,
} from '../src/data/cited-website-quotes.mjs';

export {territorialWebsiteRoutes};
export const websiteNavigationSourcePath = regionalNavigationSourcePath;
const assetDigest = '681ad1d19ac11c320c9dc0dde82a89177cb61a4220a98fb56e122ccdccfda70f';
export const websiteNavigationAssetPath = '/_astro/navigation-website-local.' + assetDigest.slice(0, 16) + '.js';

export function prepareWebsiteNavigationAsset(sourceBytes) {
  return prepareArchivedQuoteAsset(sourceBytes, websiteQuote, websiteNavigationAssetPath, assetDigest);
}

const attr = (node, name) => node.attrs?.find(attribute => attribute.name === name)?.value;
const text = node => node.value ?? (node.childNodes ?? []).map(text).join('');
function elements(root, name) {
  const matches = [];
  function visit(node) {
    if (node.tagName === name) matches.push(node);
    for (const child of node.childNodes ?? []) visit(child);
  }
  visit(root);
  return matches;
}

export function applyTerritorialWebsiteQuotes(html, route) {
  if (!territorialWebsiteRoutes.includes(route)) return html;
  const source = applyArchivedQuoteNavigation(html, route, websiteQuote, websiteNavigationAssetPath);
  const document = parse(source, {sourceCodeLocationInfo:true});
  const edits = [];
  const mains = elements(document, 'main');
  assert.equal(mains.length, 1, 'Expected one published main');
  const [main] = mains;
  const prices = elements(main, 'p').filter(p => text(p).trim().startsWith('Trois formules pour créer votre site'));
  assert.equal(prices.length, 1, 'Expected one published price paragraph');
  const labels = priceTiers.web.map(offer => offer.name.fr + ' ' + (offer.amount !== undefined
    ? offer.price.fr : 'à partir de ' + offer.min + ' € TTC'));
  for (const [index, tier] of websiteTiers.entries()) {
    const matches = elements(prices[0], 'strong').filter(strong => text(strong) === labels[index]);
    assert.equal(matches.length, 1, 'Expected original price for ' + tier);
    const strong = matches[0];
    const href = websiteTierQuote(tier);
    if (strong.parentNode.tagName === 'a') {
      assert.equal(strong.parentNode.parentNode, prices[0], 'Unexpected nested offer link');
      assert.equal(attr(strong.parentNode, 'href'), href, 'Inconsistent ' + tier + ' link');
      assert.equal(attr(strong.parentNode, 'data-conversion-event'), 'quote_click');
      assert.equal(attr(strong.parentNode, 'data-conversion-service'), 'site');
    } else {
      assert.equal(strong.parentNode, prices[0], 'Unexpected price markup');
      const {startOffset, endOffset} = strong.sourceCodeLocation;
      const link = '<a class="underline" data-conversion-event="quote_click" data-conversion-service="site" href="' + href.replaceAll('&', '&amp;') + '">';
      edits.push([startOffset, endOffset, link + source.slice(startOffset, endOffset) + '</a>']);
    }
  }

  let serviceCount = 0;
  for (const script of elements(document, 'script').filter(s => attr(s, 'type') === 'application/ld+json')) {
    const graph = JSON.parse(text(script));
    const matches = (graph['@graph'] ?? [graph]).filter(n => n['@type'] === 'Service' && n.url === 'https://flex-web.fr' + route);
    if (!matches.length) continue;
    assert.equal(matches.length, 1, 'Ambiguous service for this URL');
    const [service] = matches;
    serviceCount++;
    assert.equal(service.serviceType, 'Création de site internet', 'Unexpected service type');
    assert.deepEqual(service.offers.map(offer => offer.name), priceTiers.web.map(offer => offer.name.fr), 'Unexpected service offers');
    let changed = false;
    for (const [i, offer] of service.offers.entries()) {
      const tier = priceTiers.web[i];
      assert.equal(offer['@type'], 'Offer');
      assert.equal(offer.priceCurrency, 'EUR');
      assert.equal(offer.price, tier.amount, 'Incorrect structured price for ' + tier.id);
      assert.deepEqual(offer.priceSpecification, {
        '@type':'PriceSpecification', priceCurrency:'EUR', valueAddedTaxIncluded:true,
        ...(tier.amount !== undefined ? {price:tier.amount} : {minPrice:tier.min}),
      }, 'Incorrect price specification for ' + tier.id);
      const expected = 'https://flex-web.fr' + websiteTierQuote(tier.id);
      if (offer.url === expected) continue;
      assert.equal(offer.url, 'https://flex-web.fr/pricing/', 'Unexpected offer destination');
      offer.url = expected;
      changed = true;
    }
    if (changed) {
      edits.push([script.sourceCodeLocation.startTag.endOffset, script.sourceCodeLocation.endTag.startOffset,
        JSON.stringify(graph).replaceAll('<', '\\u003c')]);
    }
  }
  assert.equal(serviceCount, 1, 'Expected one service for this URL');

  const styles = elements(document, 'style').filter(node => attr(node, 'data-cited-quote-menu') !== undefined);
  if (styles.length) {
    assert.equal(styles.length, 1);
    assert.equal(text(styles[0]), websiteDrawerStyle);
  } else {
    const at = elements(document, 'head')[0].sourceCodeLocation.endTag.startOffset;
    edits.push([at, at, '<style data-cited-quote-menu>' + websiteDrawerStyle + '</style>']);
  }

  let result = source;
  for (const [start, end, replacement] of edits.sort((a,b) => b[0] - a[0])) {
    result = result.slice(0, start) + replacement + result.slice(end);
  }
  return result;
}
