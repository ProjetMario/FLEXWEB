import assert from 'node:assert/strict';
import sax from 'sax';
import {parseSitemap} from '../catalogue/inventory.mjs';
import {offerPriceRoutes} from '../redesign/offers/price-comparison.mjs';

const origin = 'https://flex-web.fr';

export function offerSitemapPath(route) {
  assert.ok(offerPriceRoutes.includes(route), 'Route d’offre inconnue : ' + route);
  return route.startsWith('/en/') ? '/sitemaps/english-1.xml' : '/sitemaps/principal-1.xml';
}

function entryFor(xml, path, index) {
  const entries = parseSitemap(xml, index);
  const position = entries.findIndex(entry => entry.loc === origin + path);
  assert.notEqual(position, -1, 'Entrée sitemap absente : ' + path);
  return {position, ...entries[position]};
}

function replaceDateText(field, date) {
  let written = false;
  const updated = field.replace(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|[^<]+/g, (token, cdata) => {
    if (cdata === undefined && token.startsWith('<')) return token;
    const content = (cdata ?? token).replace(/\S(?:[\s\S]*\S)?/, () => {
      const value = written ? '' : date;
      written = true;
      return value;
    });
    return cdata === undefined ? content : '<![CDATA[' + content + ']]>';
  });
  return written ? updated : updated + date;
}

// SAX positions refer to the original string. Splice only the selected field,
// so comments, namespaces, whitespace and all other entries keep their bytes.
function updateDate(xml, entry, date, index) {
  if (entry.lastmod) {
    const previousDay = entry.lastmod.slice(0, 10);
    assert.ok(previousDay <= date, 'Date rétrograde pour ' + entry.loc);
    if (previousDay === date) return xml;
  } else if (index && !Object.hasOwn(entry, 'lastmod')) return xml;

  const parser = sax.parser(true, {xmlns:true});
  const stack = [];
  let position = -1, start, end, replacement;
  parser.onopentag = node => {
    stack.push(node);
    if (stack.length === 2) position++;
    if (stack.length !== 3 || position !== entry.position || node.local !== 'lastmod') return;
    if (node.isSelfClosing) {
      start = parser.position - 2;
      end = parser.position;
      replacement = '>' + date + '</' + node.name + '>';
    } else start = parser.position;
  };
  parser.onclosetag = () => {
    const node = stack.pop();
    if (stack.length !== 2 || position !== entry.position) return;
    if (node.local === 'loc' && !Object.hasOwn(entry, 'lastmod')) {
      const tag = (stack[1].prefix ? stack[1].prefix + ':' : '') + 'lastmod';
      start = end = parser.position;
      replacement = '<' + tag + '>' + date + '</' + tag + '>';
    }
    if (node.local === 'lastmod' && !node.isSelfClosing) {
      end = parser.startTagPosition - 1;
      replacement = replaceDateText(xml.slice(start, end), date);
    }
  };
  parser.write(xml).close();
  assert.ok(replacement !== undefined, 'Position lastmod introuvable : ' + entry.loc);
  const result = xml.slice(0, start) + replacement + xml.slice(end);
  assert.equal(parseSitemap(result, index)[entry.position].lastmod, date);
  return result;
}

export function updatePageSitemaps({route, childPath, date, childXML, indexXML}) {
  assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  const day = new Date(date + 'T00:00:00Z');
  assert.ok(Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === date, 'Date de publication invalide');
  const offer = entryFor(childXML, route, false);
  const child = entryFor(indexXML, childPath, true);
  const updatedChild = updateDate(childXML, offer, date, false);
  return {
    childXML: updatedChild,
    indexXML: updatedChild === childXML ? indexXML : updateDate(indexXML, child, date, true),
  };
}

export function updateOfferSitemaps(input) {
  return updatePageSitemaps({...input, childPath:offerSitemapPath(input.route)});
}
