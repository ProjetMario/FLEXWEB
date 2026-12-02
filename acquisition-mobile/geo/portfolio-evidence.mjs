import assert from 'node:assert/strict';
import { appStore, mobileCase, mobileFaq, portfolioDate } from '../../src/data/geo/footnation-proof.mjs';

export { portfolioDate };

const archiveDate = '2026-11-03';
const oldQuestion = 'Cette réalisation prouve-t-elle une publication sur iOS ou Android ?';
const oldAnswer = 'Cette fiche porte sur une plateforme web et ses pages publiques. Elle ne revendique pas une publication sur l’App Store ou Google Play. Un projet mobile natif fait l’objet d’un périmètre et de tests distincts.';
const oldCaution = ' Une plateforme web ne prouve pas une publication d’application sur les stores.';
const mobileAnchor = (link, attrs = '') => '<a href="' + link.href + '"' + attrs + '>' + link.label + '</a>';

function changeOnce(html, before, after) {
  const count = html.split(before).length - 1;
  if (count === 0) {
    assert.equal(html.split(after).length, 2, 'Expected one updated fragment: ' + after.slice(0, 100));
    return html;
  }
  assert.equal(count, 1, 'Expected one original fragment: ' + before.slice(0, 100));
  return html.replace(before, () => after);
}

function changeVisibleDate(html) {
  const time = [...html.matchAll(/<time datetime="([^"]+)"([^>]*)>([^<]*)<\/time>/g)];
  assert.equal(time.length, 1, 'Expected one visible review date');
  const [whole, iso, attrs, label] = time[0];
  const format = date => new Intl.DateTimeFormat('fr-FR', {dateStyle:'long', timeZone:'UTC'}).format(new Date(date));
  assert.ok([archiveDate, portfolioDate].includes(iso));
  assert.equal(label, format(iso));
  return html.replace(whole, '<time datetime="' + portfolioDate + '"' + attrs + '>' + format(portfolioDate) + '</time>');
}

function updateWebSchema(html, route) {
  let matches = 0;
  const updated = html.replace(/(<script\b[^>]*type="application\/ld\+json"[^>]*>)([\s\S]*?)(<\/script>)/g,
    (whole, open, json, close) => {
      const data = JSON.parse(json);
      const graph = data['@graph'] ?? [];
      const url = 'https://flex-web.fr' + route;
      const article = graph.find(node => node['@id'] === url + '#article' && node['@type'] === 'Article');
      if (!article) return whole;
      matches++;
      const page = graph.find(node => node['@id'] === url && node['@type'] === 'WebPage');
      const faq = graph.find(node => node['@id'] === url + '#questions' && node['@type'] === 'FAQPage');
      for (const node of [article, page]) {
        assert.ok([archiveDate, portfolioDate].includes(node?.dateModified));
        node.dateModified = portfolioDate;
      }
      if (!article.citation.includes(appStore.href)) article.citation.push(appStore.href);
      const questions = faq.mainEntity.filter(q => q.name === oldQuestion || q.name === mobileFaq.question);
      assert.equal(questions.length, 1);
      const [question] = questions;
      assert.ok([oldAnswer, mobileFaq.answer].includes(question.acceptedAnswer.text));
      question.name = mobileFaq.question;
      question.acceptedAnswer.text = mobileFaq.answer;
      return open + JSON.stringify(data).replace(/</g, '\\u003c') + close;
    });
  assert.equal(matches, 1, 'Expected one Foot Nation web case study');
  return updated;
}

export function updatePortfolioPage(html, route) {
  if (route === '/realisations/') {
    const webLinkEnd = 'Découvrir le projet Foot Nation →</a>';
    const linkStyle = ' style="color:#1260d6;text-decoration:underline"';
    html = changeOnce(html, webLinkEnd + '</p>', webLinkEnd + '<br>' + mobileAnchor(mobileCase, linkStyle) + '</p>');
    html = changeOnce(html, 'ou de résultats commerciaux.' + oldCaution + '</p>', 'ou de résultats commerciaux.</p>');
    return changeVisibleDate(html);
  }
  assert.equal(route, '/realisations/foot-nation/', 'Unexpected portfolio route');
  html = changeOnce(html, oldQuestion + '</summary>', mobileFaq.question + '</summary>');
  const links = '<ul>' + mobileFaq.links.map(link => '<li>' + mobileAnchor(link) + '</li>').join('') + '</ul>';
  html = changeOnce(html, oldAnswer + '</p></details>', mobileFaq.answer + '</p>' + links + '</details>');
  return changeVisibleDate(updateWebSchema(html, route));
}
