import assert from 'node:assert/strict';
import {parse} from 'parse5';

export const countryMenuRoutes = ['/applications/suisse-romande/', '/applications/belgique-francophone/'];
export const frenchMenuLabel = 'Français';

const attr = (node, name) => node.attrs?.find(entry => entry.name === name)?.value;
const hasClass = (node, name) => (attr(node, 'class') ?? '').split(/\s+/).includes(name);
const text = node => node.value ?? (node.childNodes ?? []).map(text).join('');

function find(node, predicate, result = []) {
  if (predicate(node)) result.push(node);
  for (const child of node.childNodes ?? []) find(child, predicate, result);
  return result;
}

function only(nodes, description) {
  assert.equal(nodes.length, 1, description);
  return nodes[0];
}

export function applyCountryMenus(html, route) {
  if (!countryMenuRoutes.includes(route)) return html;
  const doc = parse(html, {sourceCodeLocationInfo:true});
  const canonical = only(find(doc, n => n.tagName === 'link' && attr(n, 'rel') === 'canonical'), 'Expected one canonical');
  assert.equal(attr(canonical, 'href'), 'https://flex-web.fr' + route, 'Wrong country page');
  assert.equal(attr(only(find(doc, n => n.tagName === 'html'), 'Expected document element'), 'lang'), 'fr');
  const header = only(find(doc, n => n.tagName === 'header' && hasClass(n, 'site-header')), 'Expected mobile offer header');
  const desktop = only(find(header, n => n.tagName === 'nav' && hasClass(n, 'desktop')), 'Expected desktop menu');
  const details = only(find(header, n => n.tagName === 'details' && hasClass(n, 'menu')), 'Expected collapsed menu');
  const mobile = only(find(details, n => n.tagName === 'nav'), 'Expected mobile navigation');

  const offsets = [];
  for (const menu of [desktop, mobile]) {
    const links = menu.childNodes.filter(n => n.tagName === 'a');
    const english = only(links.filter(n => text(n).trim() === 'English'), 'Expected English language link');
    assert.equal(attr(english, 'href'), '/en/applications/', 'Unexpected English fallback');
    const french = links.filter(n => /^(?:fr|français|french(?: website)?)$/i.test(text(n).trim()));
    if (french.length) {
      const existing = only(french, 'Duplicate French language link');
      assert.equal(text(existing).trim(), frenchMenuLabel);
      assert.equal(attr(existing, 'href'), route, 'Unexpected French destination');
      assert.equal(links[links.indexOf(english) - 1], existing, 'French and English links must be adjacent');
    } else {
      offsets.push(english.sourceCodeLocation.startOffset);
    }
  }
  // Insert into the published bytes to retain the header, Astro islands and original document formatting.
  const anchor = `<a href="${route}">${frenchMenuLabel}</a>`;
  for (const offset of offsets.sort((a, b) => b - a)) html = html.slice(0, offset) + anchor + html.slice(offset);
  return html;
}
