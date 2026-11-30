import assert from 'node:assert/strict';
import {parse} from 'parse5';
import {faqByRoute, swissStore, evidenceDate} from '../src/data/mobile-evidence.mjs';

export const mobileEvidenceRoutes = [...faqByRoute.keys(), '/realisations/footnation/', '/en/case-studies/footnation/'];
const previousDate = '2026-11-23';
const oldSwissAnswer = 'La fiche Apple suisse de FootNation est accessible depuis l’étude de cas. Vous pouvez y vérifier l’éditeur et les fonctions présentées.';
const previousStore = 'https://apps.apple.com/ch/app/footnation-football-clubs/id6803557829';

const attr = (node, name) => node.attrs?.find(a => a.name === name)?.value;
const text = node => node.value ?? (node.childNodes ?? []).map(text).join('');
function nodes(node, predicate, result = []) {
  if (predicate(node)) result.push(node);
  for (const child of node.childNodes ?? []) nodes(child, predicate, result);
  return result;
}
function one(items, description) {
  assert.equal(items.length, 1, description);
  return items[0];
}

// Limit snapshot changes to the editorial fields. The deployed contact, language and analytics code is independent.
export function applyMobileEvidence(html, route) {
  assert.ok(mobileEvidenceRoutes.includes(route), 'Unexpected editorial route: ' + route);
  const doc = parse(html, {sourceCodeLocationInfo:true});
  const canonical = one(nodes(doc, n => n.tagName === 'link' && attr(n, 'rel') === 'canonical'), route);
  assert.equal(attr(canonical, 'href'), 'https://flex-web.fr' + route);
  const en = route.startsWith('/en/');
  const caseStudy = route.endsWith('/footnation/');
  const records = nodes(doc, n => n.tagName === 'script' && attr(n,'type') === 'application/ld+json')
    .map(script => ({script, data:JSON.parse(text(script))}));
  const targetType = caseStudy ? 'Article' : 'FAQPage';
  const record = one(records.filter(r => r.data['@graph']?.some(entity => entity['@type'] === targetType)), targetType + ' on ' + route);
  const entity = one(record.data['@graph'].filter(e => e['@type'] === targetType), route);
  const edits = [];
  function inner(node, replacement) {
    const {startTag, endTag} = node.sourceCodeLocation;
    edits.push([startTag.endOffset, endTag.startOffset, replacement]);
  }
  function attribute(node, name, value) {
    const loc = node.sourceCodeLocation.attrs[name];
    edits.push([loc.startOffset, loc.endOffset, `${name}="${value}"`]);
  }
  if (caseStudy) {
    const link = one(nodes(doc, n => n.tagName === 'a' && attr(n,'href')?.startsWith('https://apps.apple.com/ch/app/')), 'Swiss store link');
    const next = swissStore[en ? 'en' : 'fr'];
    assert.ok([previousStore, next].includes(attr(link,'href')), 'Unexpected Swiss store URL');
    attribute(link, 'href', next);
    assert.ok([previousDate,evidenceDate].includes(entity.dateModified), 'Unexpected case study revision');
    entity.dateModified = evidenceDate;
  } else {
    const faq = one(nodes(doc, n => n.tagName === 'section' && attr(n,'id') === 'faq'), 'FAQ section');
    const questions = nodes(faq, n => n.tagName === 'details').map(details => {
      const summary = one(nodes(details, n => n.tagName === 'summary'), 'Question');
      const answer = one(nodes(details, n => n.tagName === 'p'), 'Answer');
      return {details, summary, answer};
    });
    assert.deepEqual(questions.map(q => [text(q.summary), text(q.answer)]), entity.mainEntity.map(q => [q.name, q.acceptedAnswer.text]), 'Visible and structured questions disagree');
    const isSwiss = route === '/applications/suisse-romande/';
    const item = faqByRoute.get(route);
    const existing = questions.filter(q => text(q.summary) === item.question);
    if (existing.length) {
      const current = one(existing, item.question);
      const answer = text(current.answer);
      assert.ok(answer === item.answer || (isSwiss && answer === oldSwissAnswer), 'Unexpected editorial answer');
      inner(current.answer, item.markup);
      one(entity.mainEntity.filter(q => q.name === item.question), item.question).acceptedAnswer.text = item.answer;
    } else {
      assert.ok(!isSwiss, 'Missing Swiss store question');
      const pilotQuestion = en ? 'Can we start with a pilot team?' : 'Peut-on commencer avec une seule équipe ?';
      const template = one(questions.filter(q => text(q.summary) === pilotQuestion), 'Business FAQ template');
      // Reuse the exact Astro scope attributes from this deployment for the new question.
      const open = node => html.slice(node.sourceCodeLocation.startTag.startOffset, node.sourceCodeLocation.startTag.endOffset);
      const markup = open(template.details) + open(template.summary) + item.question + '</summary>' + open(template.answer) + item.markup + '</p></details>';
      const at = faq.sourceCodeLocation.endTag.startOffset;
      edits.push([at, at, markup]);
      entity.mainEntity.push({'@type':'Question', name:item.question, acceptedAnswer:{'@type':'Answer', text:item.answer}});
    }
  }
  const time = one(nodes(doc, n => n.tagName === 'time' && n.parentNode && attr(n.parentNode,'class') === (caseStudy ? 'date' : 'review')), 'Review date');
  assert.ok([previousDate,evidenceDate].includes(attr(time,'datetime')), 'Unexpected review date on ' + route);
  attribute(time, 'datetime', evidenceDate);
  inner(time, new Intl.DateTimeFormat(en ? 'en-GB' : 'fr-FR', {dateStyle:'long',timeZone:'UTC'}).format(new Date(evidenceDate)));
  inner(record.script, JSON.stringify(record.data).replaceAll('<','\\u003c'));
  for (const [start,end,value] of edits.sort((a,b) => b[0] - a[0])) html = html.slice(0,start) + value + html.slice(end);
  return html;
}
