// The static build and the immutable catalogue use the same in-page quote links.
import assert from 'node:assert/strict';
import {parse} from 'parse5';
import {priceTiers} from '../src/data/pricing.mjs';

const budgetRoute = '/creation-site-internet-pas-cher/';
export const quoteEntryRoutes = [budgetRoute, '/creation-site-internet-vevey/', '/creation-site-internet-chambery/'];
const quote = '/demarrer/?service=site';
const phone = 'tel:+33757830262';
const firstOffer = priceTiers.web.find(tier => tier.id === 'essentielle');

// The archived city pages predate BaseLayout's ConversionEvents component. This is
// the existing consent-aware module from the same Netlify snapshot as those pages.
const archivedEvents = '/_astro/ConversionEvents.astro_astro_type_script_index_0_lang.DcymbBtq.js';

export function renderQuoteEntry(route) {
  assert.ok(quoteEntryRoutes.includes(route), route);
  const action = 'href="' + quote + '" data-conversion-event="quote_click" data-conversion-service="site"';
  if (route === budgetRoute) {
    return '<a data-flexweb-quote-entry class="action" style="min-height:44px" ' + action + '>Demander un devis pour mon site</a>';
  }
  return `<div data-flexweb-quote-entry style="margin:1.25rem 0">
<p><strong>Site vitrine ${firstOffer.name.fr} · ${firstOffer.price.fr}</strong> en paiement unique. <a href="/pricing/" style="text-decoration:underline">Voir les prestations et les options</a></p>
<div style="display:flex;align-items:center;flex-wrap:wrap;gap:.3rem 1.25rem;margin-top:.6rem">
<a ${action} style="display:inline-flex;align-items:center;min-height:44px;padding:.5rem 1.2rem;border-radius:2rem;background:#0066c9;color:white;font-weight:600">Demander un devis pour mon site</a>
<a href="${phone}" data-conversion-event="phone_click" data-conversion-service="site" style="display:inline-flex;align-items:center;min-height:44px;text-decoration:underline">Appeler le +33 7 57 83 02 62</a>
</div></div>`;
}

const attr = (node, key) => node.attrs?.find(a => a.name === key)?.value;
function elements(node, tag) {
  return [...(node.tagName === tag ? [node] : []), ...(node.childNodes ?? []).flatMap(c => elements(c, tag))];
}

export function applyQuoteEntry(html, route) {
  assert.ok(quoteEntryRoutes.includes(route), 'Unexpected quote entry route: ' + route);
  const doc = parse(html, {sourceCodeLocationInfo:true});
  const canonical = elements(doc, 'link').filter(n => attr(n, 'rel') === 'canonical');
  assert.equal(canonical.length, 1, 'Missing or ambiguous canonical on ' + route);
  assert.equal(attr(canonical[0], 'href'), 'https://flex-web.fr' + route, 'Wrong canonical on ' + route);
  const headings = elements(doc, 'h1');
  assert.equal(headings.length, 1, route);
  const h1 = headings[0];
  const siblings = h1.parentNode.childNodes.filter(n => n.tagName);
  const budget = route === budgetRoute;
  const start = siblings.indexOf(h1) + 1;
  const firstSection = siblings.findIndex((n, i) => i >= start && n.tagName === 'section');
  assert.ok(budget ? h1.parentNode.tagName === 'header' : firstSection > start, 'Missing page introduction: ' + route);
  const intro = siblings.slice(start, firstSection === -1 ? siblings.length : firstSection);
  const links = intro.flatMap(n => elements(n, 'a'));
  if (links.some(n => attr(n, 'href') === quote)) return html;

  let after = h1;
  if (budget) {
    // Keep the existing contact action's text, URL and event as a secondary link.
    const contacts = links.filter(n => attr(n, 'class') === 'action');
    assert.equal(contacts.length, 1, 'Missing main contact action: ' + route);
    assert.ok(links.some(n => attr(n, 'href') === phone), 'Missing published phone link: ' + route);
    const loc = contacts[0].sourceCodeLocation.attrs.class;
    html = html.slice(0, loc.startOffset) + 'class="underline"' + html.slice(loc.endOffset);
  } else {
    after = intro[0];
    assert.equal(after?.tagName, 'p', 'Missing lead: ' + route);
    const hasListener = elements(doc, 'script').some(n =>
      attr(n, 'src')?.includes('/ConversionEvents.') || n.childNodes?.some(c => c.value?.includes('data-conversion-event') && c.value.includes('phone_click')));
    if (!hasListener) {
      assert.ok(html.includes('/_astro/global.Q1lBFseD.css'), 'Unknown archived CSS and conversion runtime: ' + route);
      const body = elements(doc, 'body')[0];
      const at = body.sourceCodeLocation.endTag.startOffset;
      html = html.slice(0, at) + '<script type="module" src="' + archivedEvents + '"></script>' + html.slice(at);
    }
  }
  const at = after.sourceCodeLocation.endOffset;
  return html.slice(0, at) + renderQuoteEntry(route) + html.slice(at);
}
