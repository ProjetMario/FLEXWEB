import assert from 'node:assert/strict';
import test from 'node:test';
import {applyMobileEvidence} from './mobile-evidence.mjs';
import {distributionFaq, englishDistributionFaq, swissProofFaq, swissStore} from '../src/data/mobile-evidence.mjs';

const oldStore = 'https://apps.apple.com/ch/app/footnation-football-clubs/id6803557829';
const oldAnswer = 'La fiche Apple suisse de FootNation est accessible depuis l’étude de cas. Vous pouvez y vérifier l’éditeur et les fonctions présentées.';

function fixture(route, faq) {
  const links = `<a href="${oldStore}">Suisse</a>`;
  const schema = faq
    ? {'@type':'FAQPage',mainEntity:[{'@type':'Question',name:faq[0],acceptedAnswer:{'@type':'Answer',text:faq[1]}}]}
    : {'@type':'Article',datePublished:'2026-11-23',dateModified:'2026-11-23'};
  const section = faq
    ? `<section id="faq"><details data-astro-cid-test><summary>${faq[0]}</summary><p>${faq[1]}</p></details></section>`
    : links;
  return `<!doctype html><head><link rel="canonical" href="https://flex-web.fr${route}"><script type="application/ld+json">${JSON.stringify({'@graph':[schema]})}</script></head><body>${section}<p class="${faq ? 'review' : 'date'}"><time datetime="2026-11-23">23 novembre 2026</time></p><a href="/demarrer/application/">Demander un devis</a></body>`;
}

for (const [route, prior, expected] of [
  ['/applications/entreprises/', ['Peut-on commencer avec une seule équipe ?', 'Un groupe pilote.'], distributionFaq],
  ['/en/applications/businesses/', ['Can we start with a pilot team?', 'A pilot team.'], englishDistributionFaq],
  ['/applications/suisse-romande/', [swissProofFaq.question, oldAnswer], swissProofFaq],
]) {
  test(route + ' keeps the source links visible and the structured answer in sync', () => {
    const original = fixture(route, prior);
    const result = applyMobileEvidence(original, route);
    assert.ok(result.includes('<p>' + expected.markup + '</p>'));
    const data = JSON.parse(result.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
    assert.equal(data['@graph'][0].mainEntity.filter(q => q.name === expected.question && q.acceptedAnswer.text === expected.answer).length, 1);
    assert.ok(result.includes('<a href="/demarrer/application/">Demander un devis</a>'));
    assert.equal(applyMobileEvidence(result, route), result);
    assert.throws(() => applyMobileEvidence(original.replace('<summary>', '<summary>incohérent '), route));
  });
}

for (const [route, lang] of [['/realisations/footnation/','fr'],['/en/case-studies/footnation/','en']]) {
  test(route + ' retains the Swiss storefront and uses the reader’s language', () => {
    const original = fixture(route);
    const result = applyMobileEvidence(original, route);
    assert.ok(result.includes('href="' + swissStore[lang] + '"'));
    assert.ok(result.includes('"datePublished":"2026-11-23"'));
    assert.equal(applyMobileEvidence(result, route), result);
    assert.throws(() => applyMobileEvidence(original.replace(oldStore, 'https://example.org/'), route));
  });
}
