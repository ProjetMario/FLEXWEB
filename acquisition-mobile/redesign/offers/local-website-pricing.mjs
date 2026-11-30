import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { parse } from 'parse5';
import { priceTiers } from '../../src/data/pricing.mjs';

const pricingUrl = 'https://flex-web.fr/pricing/';
const tiers = priceTiers.web;
const price = tier => tier.amount !== undefined ? tier.price.fr : `à partir de ${tier.min} € TTC`;
const tierText = tier => `${tier.name.fr} ${price(tier)}`;
const summary = tiers.map(tierText).join(', ');
const summaryHtml = tiers.map(tier => `<strong>${tierText(tier)}</strong>`).join(', ');

const oldBlock = 'Site vitrine simple : <strong>299 € TTC</strong>. Site vitrine complet : <strong>990 € TTC</strong>.';
const oldAnswer = 'Le site vitrine simple est proposé à 299 € TTC et le site vitrine complet à 990 € TTC, payés une seule fois.';
const newAnswer = `Trois formules sont proposées pour la création du site : ${summary}. La création est payée une seule fois.`;
const oldSubscription = 'La création du site est payée une seule fois, à 299 € TTC ou 990 € TTC.';
const newSubscription = `La création du site est payée une seule fois, selon la formule choisie : ${summary}.`;

const editorialUpdates = [
  ['Le <strong>site vitrine simple est proposé à 299 € TTC</strong> et le <strong>site vitrine complet à 990 € TTC</strong>, payés une seule fois.',
    `Trois formules sont proposées pour la création du site : ${summaryHtml}. La création est payée une seule fois.`],
  ['Le <strong>site vitrine simple à 299 € TTC</strong> permet de présenter votre entreprise et de faciliter un premier contact. Le <strong>site vitrine complet à 990 € TTC</strong> prévoit une présentation et une personnalisation plus développées dans le périmètre du devis.',
    tiers.map(tier => `<strong>${tierText(tier)}</strong>. ${tier.scope.fr}`).join(' ')],
];

function offer(name, amount, minimum = false) {
  const unit = { '@type': 'PriceSpecification', priceCurrency: 'EUR', valueAddedTaxIncluded: true };
  unit[minimum ? 'minPrice' : 'price'] = amount;
  const entry = { '@type': 'Offer', name, priceCurrency: 'EUR', url: pricingUrl, priceSpecification: unit };
  if (!minimum) entry.price = amount;
  return entry;
}

const oldOffers = [offer('Site vitrine simple', '299'), offer('Site vitrine complet', '990')];
const newOffers = tiers.map(tier => offer(tier.name.fr, tier.amount ?? tier.min, tier.amount === undefined));

function elements(node, tag, result = []) {
  if (node.tagName === tag) result.push(node);
  for (const child of node.childNodes ?? []) elements(child, tag, result);
  return result;
}

const attr = (node, name) => node.attrs.find(a => a.name === name)?.value;
const textOf = node => node.value ?? (node.childNodes ?? []).map(textOf).join('');

/** Update the published local website offer page in place, keeping its surrounding HTML byte-for-byte. */
export function applyLocalWebsitePricing(html, route) {
  assert.match(route, /^\/creation-site-internet-(?!pas-cher\/)[a-z0-9-]+\/$/);
  const document = parse(html, { sourceCodeLocationInfo: true });
  const canonical = elements(document, 'link').filter(node => attr(node, 'rel') === 'canonical');
  assert.equal(canonical.length, 1, `Missing or ambiguous canonical on ${route}`);
  assert.equal(attr(canonical[0], 'href'), 'https://flex-web.fr' + route, `Wrong canonical on ${route}`);

  const newBlock = `Trois formules pour créer votre site : ${summaryHtml}.`;
  const priceBlocks = [oldBlock, newBlock].reduce((count, block) => count + html.split(block).length - 1, 0);
  assert.equal(priceBlocks, 1, `Unexpected local pricing block on ${route}`);

  const paragraphs = elements(document, 'p').map(p => textOf(p).trim());
  let serviceCount = 0;
  let pricingFaqCount = 0;
  const edits = [];
  for (const script of elements(document, 'script').filter(node => attr(node, 'type') === 'application/ld+json')) {
    const raw = textOf(script);
    const data = JSON.parse(raw);
    let changed = false;
    for (const entity of data['@graph'] ?? []) {
      if (entity['@type'] === 'Service') {
        serviceCount++;
        if (!isDeepStrictEqual(entity.offers, newOffers)) {
          assert.deepEqual(entity.offers, oldOffers, `Unknown structured offers on ${route}`);
          entity.offers = newOffers;
          changed = true;
        }
      }
      if (entity['@type'] !== 'FAQPage') continue;
      for (const question of entity.mainEntity) {
        const answer = question.acceptedAnswer.text;
        if (answer.startsWith(oldAnswer) || answer.startsWith(newAnswer)) {
          pricingFaqCount++;
          assert.ok(paragraphs.includes(answer), `Pricing FAQ missing from the visible page on ${route}`);
        }
        const updated = answer.replace(oldAnswer, newAnswer).replace(oldSubscription, newSubscription);
        if (updated !== answer) {
          question.acceptedAnswer.text = updated;
          changed = true;
        }
      }
    }
    if (changed) {
      const { startTag, endTag } = script.sourceCodeLocation;
      edits.push({ start: startTag.endOffset, end: endTag.startOffset, value: JSON.stringify(data).replaceAll('<', '\\u003c') });
    }
  }
  assert.equal(serviceCount, 1, `Expected one local service on ${route}`);
  assert.equal(pricingFaqCount, 1, `Expected one local pricing FAQ on ${route}`);

  for (const edit of edits.reverse()) html = html.slice(0, edit.start) + edit.value + html.slice(edit.end);
  for (const [before, after] of [[oldBlock, newBlock], [oldAnswer, newAnswer], [oldSubscription, newSubscription], ...editorialUpdates]) {
    html = html.replaceAll(before, after);
  }
  assert.doesNotMatch(html, /site vitrine (?:simple|complet)[^<.!?]{0,45}(?:299|990)|299 € TTC ou 990 € TTC/i, `Unrecognized legacy pricing on ${route}`);
  return html;
}
