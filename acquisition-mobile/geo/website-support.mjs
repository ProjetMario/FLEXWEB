import assert from 'node:assert/strict';
import {parse} from 'parse5';
import {
  websiteSupportDate, websiteSupportRoutes, websiteSupportEn, websiteSupportFr,
} from '../../src/data/geo/website-support.mjs';

const questions = [
  'Faut-il payer un abonnement tous les mois ?', 'Do I have to pay a monthly subscription?',
  'Faut-il une option mensuelle ?', 'Is a monthly subscription required?',
];
const text = node => node.value ?? (node.childNodes ?? []).map(text).join('');
const attr = (node, name) => node.attrs?.find(attribute => attribute.name === name)?.value;
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function find(node, name) {
  return [ ...(node.tagName === name ? [node] : []), ...(node.childNodes ?? []).flatMap(child => find(child, name)) ];
}
function only(nodes, hint) {
  assert.equal(nodes.length, 1, hint);
  return nodes[0];
}

// Keep the published components, form links, language controls and Astro scopes byte-for-byte.
export function applyWebsiteSupport(html, route) {
  const index = websiteSupportRoutes.indexOf(route);
  if (index === -1) return html;
  const doc = parse(html, {sourceCodeLocationInfo: true});
  const canonical = only(find(doc, 'link').filter(n => attr(n,'rel') === 'canonical'), route);
  assert.equal(attr(canonical, 'href'), 'https://flex-web.fr' + route);
  const main = only(find(doc,'main'), route);
  const en = route.startsWith('/en/');
  const copy = en ? websiteSupportEn : websiteSupportFr;
  const question = questions[index];
  const summary = only(find(main,'summary').filter(n => text(n).trim() === question), question);
  const answer = only(find(summary.parentNode, 'p'), question);
  const edits = [];
  function replaceContents(node, value) {
    const {startTag, endTag} = node.sourceCodeLocation;
    edits.push([startTag.endOffset, endTag.startOffset, value]);
  }
  function changeText(node, value) {
    assert.ok(node.childNodes.every(child => child.nodeName === '#text'), 'Unexpected inline markup');
    replaceContents(node, escape(value));
  }

  if (index < 2) {
    const legacy = en ? 'Maintenance and changes' : 'Maintenance et modifications';
    const header = only(find(main,'th').filter(n => [legacy,copy.rows[0][0]].includes(text(n))), route + ' maintenance');
    const row = header.parentNode;
    const tableRows = find(row.parentNode,'tr');
    const before = html.slice(row.sourceCodeLocation.startOffset, row.sourceCodeLocation.endOffset);
    function makeRow(values) {
      let template = before;
      const cells = row.childNodes.filter(node => ['th','td'].includes(node.tagName));
      assert.equal(cells.length, values.length);
      for (let i=cells.length-1;i>=0;i--) {
        const {startTag, endTag} = cells[i].sourceCodeLocation;
        const start = row.sourceCodeLocation.startOffset;
        template = template.slice(0,startTag.endOffset-start) + escape(values[i]) + template.slice(endTag.startOffset-start);
      }
      return template;
    }
    const crm = tableRows.filter(n => n.childNodes.some(c => c.tagName === 'th' && text(c) === copy.rows[1][0]));
    assert.ok(crm.length <= 1, 'Duplicate CRM option');
    if (crm.length) assert.equal(tableRows.indexOf(crm[0]), tableRows.indexOf(row)+1);
    edits.push([row.sourceCodeLocation.startOffset, (crm[0] ?? row).sourceCodeLocation.endOffset, copy.rows.map(makeRow).join('')]);
  } else {
    const heading = en ? 'Which support options are available?' : 'Quel budget prévoir et qui possède le domaine ?';
    const section = only(find(main,'h2').filter(n => text(n) === heading), heading).parentNode;
    const paras = section.childNodes.filter(n => n.tagName === 'p');
    if (en) {
      assert.equal(paras.length, copy.paragraphs.length);
      copy.paragraphs.forEach((value,i) => changeText(paras[i], value));
    } else {
      assert.equal(paras.length, 2);
      changeText(paras[1], copy.scope);
    }
  }

  const originalAnswer = text(answer).trim();
  changeText(answer, copy.faq);
  const reviewed = new Intl.DateTimeFormat(en ? 'en-GB' : 'fr-FR', {dateStyle:'long',timeZone:'UTC'})
    .format(new Date(websiteSupportDate + 'T12:00:00Z'));
  const dates = find(main,'time').filter(n => /\b(meta|review)\b/.test(attr(n.parentNode,'class') ?? ''));
  assert.ok(dates.length > 0, 'Editorial revision missing');
  for (const date of dates) {
    const old = attr(date,'datetime');
    assert.match(old, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(old <= websiteSupportDate);
    const {startOffset,endOffset} = date.sourceCodeLocation.attrs.datetime;
    edits.push([startOffset,endOffset,'datetime="' + websiteSupportDate + '"']);
    changeText(date,reviewed);
  }

  let faqCount = 0, pageCount = 0;
  for (const script of find(doc,'script').filter(n => attr(n,'type') === 'application/ld+json')) {
    const data = JSON.parse(text(script));
    const previous = JSON.stringify(data);
    for (const node of data['@graph'] ?? (Array.isArray(data) ? data : [data])) {
      if (node['@type'] === 'FAQPage') {
        const faq = only(node.mainEntity.filter(item => item.name === question), question);
        assert.equal(faq.acceptedAnswer.text,originalAnswer,'FAQ visible and structured must match');
        faq.acceptedAnswer.text = copy.faq;
        faqCount++;
      } else if (['WebPage','Article'].includes(node['@type']) && node.dateModified) {
        assert.ok(node.dateModified <= websiteSupportDate);
        node.dateModified = websiteSupportDate;
        if (node['@type'] === 'WebPage') pageCount++;
      }
    }
    if (JSON.stringify(data) !== previous) replaceContents(script,JSON.stringify(data).replaceAll('<','\\u003c'));
  }
  assert.equal(faqCount,1);
  assert.equal(pageCount,1);
  for (const [start,end,value] of edits.sort((a,b) => b[0]-a[0])) {
    html = html.slice(0,start) + value + html.slice(end);
  }
  return html;
}
