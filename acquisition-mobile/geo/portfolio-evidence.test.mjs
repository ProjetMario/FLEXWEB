import test from 'node:test';
import assert from 'node:assert/strict';
import { portfolioDate, updatePortfolioPage } from './portfolio-evidence.mjs';
import { mobileCase, appStore, mobileFaq } from '../../src/data/geo/footnation-proof.mjs';

const date = '<time datetime="2026-11-03" data-astro-cid-123>3 novembre 2026</time>';
const web = '/realisations/foot-nation/';
const url = 'https://flex-web.fr' + web;
const question = 'Cette réalisation prouve-t-elle une publication sur iOS ou Android ?';
const answer = 'Cette fiche porte sur une plateforme web et ses pages publiques. Elle ne revendique pas une publication sur l’App Store ou Google Play. Un projet mobile natif fait l’objet d’un périmètre et de tests distincts.';

test('adds the iOS case alongside the web project, preserving its link and rejecting ambiguous cards', () => {
  const card = '<p><a href="' + web + '">Découvrir le projet Foot Nation →</a></p>';
  const before = card + '<p>Sans statistiques ou de résultats commerciaux. Une plateforme web ne prouve pas une publication d’application sur les stores.</p>' + date;
  const html = updatePortfolioPage(before, '/realisations/');
  assert.ok(html.includes('href="' + web + '"'));
  assert.ok(html.includes('href="' + mobileCase.href + '"'));
  assert.ok(html.includes(portfolioDate));
  assert.equal(updatePortfolioPage(html, '/realisations/'), html);
  assert.throws(() => updatePortfolioPage(before + card, '/realisations/'));
  assert.throws(() => updatePortfolioPage(before, '/'));
});

test('the visible answer and the FAQ schema agree, and only the case study gains the Apple citation', () => {
  const otherGraph = '<script type="application/ld+json">{"@graph":[{"@type":"WebSite"}]}</script>';
  const oldCitation = 'https://www.foot-nation.com/';
  const graph = [
    {'@id':url + '#article', '@type':'Article', dateModified:'2026-11-03', citation:[oldCitation]},
    {'@id':url, '@type':'WebPage', dateModified:'2026-11-03'},
    {'@id':url + '#questions', '@type':'FAQPage', mainEntity:[{name:question, acceptedAnswer:{text:answer}}]},
  ];
  const before = date + '<details><summary>' + question + '</summary><p>' + answer + '</p></details>' + otherGraph +
    '<script type="application/ld+json">' + JSON.stringify({'@graph':graph}) + '</script>';
  const result = updatePortfolioPage(before, web);
  assert.ok(result.includes(otherGraph));
  const html = result.slice(0, result.indexOf(otherGraph));
  assert.ok(html.includes('<summary>' + mobileFaq.question + '</summary><p>' + mobileFaq.answer + '</p>'));
  for (const link of mobileFaq.links) assert.ok(html.includes('href="' + link.href + '"'));
  const scripts = [...result.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  const [article, page, faq] = JSON.parse(scripts[1][1])['@graph'];
  assert.deepEqual(article.citation, [oldCitation, appStore.href]);
  assert.equal(article.dateModified, portfolioDate);
  assert.equal(page.dateModified, portfolioDate);
  assert.equal(faq.mainEntity[0].acceptedAnswer.text, mobileFaq.answer);
  assert.equal(updatePortfolioPage(result, web), result);
  assert.throws(() => updatePortfolioPage(before.replace('2026-11-03', '2027-01-01'), web));
});
