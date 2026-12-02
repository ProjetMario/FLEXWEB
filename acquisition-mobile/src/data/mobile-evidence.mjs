// Public evidence shared by the Astro pages and the targeted update of an archived deployment.
export const evidenceDate = '2026-11-30';
export const footNationPaths = {fr: '/realisations/footnation/', en: '/en/case-studies/footnation/'};
export const swissStore = {
  fr: 'https://apps.apple.com/ch/app/footnation-football-clubs/id6803557829?l=fr-FR',
  en: 'https://apps.apple.com/ch/app/footnation-soccer-football/id6803557829?l=en-GB',
};

function faq(question, parts) {
  const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const answer = parts.map(part => typeof part === 'string' ? part : part.label).join('');
  const markup = parts.map(part => typeof part === 'string' ? escape(part) : `<a href="${escape(part.url)}">${escape(part.label)}</a>`).join('');
  return {question, answer, markup};
}

export const distributionFaq = faq('Comment réserver l’installation de notre application aux salariés ?', [
  'Sur iPhone et iPad, une ', {label:'app personnalisée Apple', url:'https://support.apple.com/fr-ch/guide/deployment/dep0113f6e18/web'},
  ' peut être distribuée aux organisations désignées. Sur Android, une ', {label:'application privée sur Google Play d’entreprise', url:'https://support.google.com/work/android/answer/9495634?hl=fr'},
  ' peut être mise à disposition des équipes autorisées. Pour le devis, indiquez qui gère les appareils, qui administre les comptes de distribution et qui retire les accès au départ d’un salarié. Les essais sur votre parc et les conditions de chaque plateforme déterminent le mode de distribution retenu.',
]);

export const englishDistributionFaq = faq('How can we make the app available only to our employees?', [
  'On iPhone and iPad, an ', {label:'Apple Custom App', url:'https://support.apple.com/guide/deployment/distribute-custom-apps-dep0113f6e18/web'},
  ' can be distributed to designated organisations. On Android, a ', {label:'private app in managed Google Play', url:'https://support.google.com/work/android/answer/9495634?hl=en'},
  ' can be made available to authorised teams. When requesting a quote, tell us who manages the devices, who owns the distribution accounts and who revokes access when an employee leaves. Testing on your devices and each platform’s requirements determine the distribution method.',
]);

export const swissProofFaq = faq('Avez-vous une application visible sur la boutique suisse ?', [
  'Oui. La ', {label:'fiche suisse de FootNation sur l’App Store', url:swissStore.fr},
  ' présente l’application pour iPhone et iPad et indique FLEX IMMO comme éditeur. Vous pouvez y consulter les captures en complément de l’étude de cas.',
]);

export const faqByRoute = new Map([
  ['/applications/entreprises/', distributionFaq],
  ['/en/applications/businesses/', englishDistributionFaq],
  ['/applications/suisse-romande/', swissProofFaq],
]);
export const evidenceFaqs = new Map([...faqByRoute.values()].map(item => [item.question, item]));
