import assert from 'node:assert/strict';
import {parse} from 'parse5';
import {pricingLocationFaq} from '../../src/data/geo/pricing-location.mjs';

export const pricingFaqRoutes = ['/pricing/', '/en/pricing/'];
const oldQuestion = 'Intervenez-vous en dehors de la Savoie et de la Haute-Savoie ?';
const englishTemplate = 'When is the project delivered and paid for?';
const attr = (node, name) => node.attrs?.find(item => item.name === name)?.value;
const text = node => node.value ?? (node.childNodes ?? []).map(text).join('');
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
function find(node, match, result = []) {
  if (match(node)) result.push(node);
  for (const child of node.childNodes ?? []) find(child, match, result);
  return result;
}
function one(items, label) {
  assert.equal(items.length, 1, label);
  return items[0];
}
export function applyPricingSwissFaq(html, route) {
  if (!pricingFaqRoutes.includes(route)) return html;
  const doc = parse(html, {sourceCodeLocationInfo:true});
  const english = route === '/en/pricing/';
  const {question, answer} = pricingLocationFaq[english ? 'en' : 'fr'];
  const tags = name => find(doc, n => n.tagName === name);
  const canonical = one(tags('link').filter(n => attr(n,'rel') === 'canonical'), route);
  assert.equal(attr(canonical,'href'), 'https://flex-web.fr' + route);
  const graphs = tags('script').filter(n => attr(n,'type') === 'application/ld+json').map(script => {
    const data = JSON.parse(text(script));
    return {script, data, nodes:data['@graph'] ?? [data]};
  });
  const graph = one(graphs.filter(g => g.nodes.some(n => n['@type'] === 'FAQPage')), 'Pricing FAQ graph');
  const faq = one(graph.nodes.filter(n => n['@type'] === 'FAQPage'), 'Pricing FAQ');
  const previous = JSON.stringify(graph.data);
  const active = faq.mainEntity.filter(item => item.name === question || (!english && item.name === oldQuestion));
  const templateName = active.length ? one(active,'Pricing location FAQ').name : englishTemplate;
  if (!english) assert.ok(active.length, 'French location question missing');
  const summary = one(tags('summary').filter(n => text(n).trim() === templateName),templateName);
  const details = summary.parentNode;
  const paragraph = one(details.childNodes.filter(n => n.tagName === 'p'),'Pricing answer paragraph');
  const edits = [];
  if (active.length) {
    const item = active[0];
    assert.equal(text(paragraph).trim(),item.acceptedAnswer.text, 'Visible and structured source answer differ');
    if (item.name !== question) {
      const label = one(summary.childNodes.filter(c => c.nodeName === '#text' && c.value.trim() === templateName),templateName);
      edits.push([label.sourceCodeLocation.startOffset,label.sourceCodeLocation.endOffset,escape(question)]);
      item.name = question;
    }
    if (item.acceptedAnswer.text !== answer) {
      const loc = paragraph.sourceCodeLocation;
      edits.push([loc.startTag.endOffset,loc.endTag.startOffset,escape(answer)]);
      item.acceptedAnswer.text = answer;
    }
  } else {
    const opening = n => html.slice(n.sourceCodeLocation.startTag.startOffset,n.sourceCodeLocation.startTag.endOffset);
    const position = details.sourceCodeLocation.endOffset;
    edits.push([position,position,opening(details)+opening(summary)+escape(question)+'</summary>'+opening(paragraph)+escape(answer)+'</p></details>']);
    faq.mainEntity.push({'@type':'Question',name:question,acceptedAnswer:{'@type':'Answer',text:answer}});
  }
  // The English price page used to describe only the website and CRM in its WebPage node.
  for (const page of graph.nodes.filter(n => n['@type'] === 'WebPage' && n.url === 'https://flex-web.fr'+route)) {
    page.name = text(one(tags('h1'),'Pricing H1')).trim();
    page.description = attr(one(tags('meta').filter(n => attr(n,'name') === 'description'),'Pricing description'),'content');
  }
  if (previous !== JSON.stringify(graph.data)) {
    const loc = graph.script.sourceCodeLocation;
    edits.push([loc.startTag.endOffset,loc.endTag.startOffset,JSON.stringify(graph.data).replaceAll('<','\\u003c')]);
  }
  for (const [start,end,markup] of edits.sort((a,b) => b[0]-a[0])) html=html.slice(0,start)+markup+html.slice(end);
  return html;
}
