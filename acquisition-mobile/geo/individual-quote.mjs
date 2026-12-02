import {individualQuoteCopy, individualQuoteHref} from './individual-quote-copy.mjs';

const route = /^\/projets-sites\/(?:suisse\/(fr|de|it)\/)?particuliers\/[a-z0-9]+(?:-[a-z0-9]+)*-(fr|ch)-[a-z0-9]+\/$/;
const previous = {
  fr:['Écrire pour étudier mon projet','Contacter Flex-Web','Vous pouvez également écrire à ','Formulaire de contact'],
  de:['Projekt über das Formular besprechen','Flex-Web über das Kontaktformular erreichen','Oder schreiben Sie an ','Kontaktformular (Englisch)'],
  it:['Discutere il progetto tramite il modulo','Contattare Flex-Web tramite il modulo','In alternativa, utilizzi il ','modulo di contatto (inglese)'],
};
const restriction = 'Le formulaire de devis en ligne est actuellement réservé aux professionnels. Flex-Web accepte les projets de particuliers ; contactez-nous par e-mail pour préciser le périmètre et les conditions applicables.';

export function isIndividualQuotePath(path) {
  const match = route.exec(path);
  return Boolean(match && (!match[1] || match[2] === 'ch'));
}

// Limit the edit to the two rendered actions and their adjacent instructions
// inside this particular archived Astro article. Newer layouts pass through.
export function applyIndividualQuote(path, html) {
  if (!isIndividualQuotePath(path)) return html;
  const [head, body] = html.split('</head>');
  const lang = head.match(/<html\s+lang="(fr|de|it)"/i)?.[1];
  if (!lang || !body || !head.includes('<link rel="canonical" href="https://flex-web.fr' + path + '">')) return html;
  const matches = [...body.matchAll(/<article\b[^>]*>[\s\S]*?<\/article>/g)];
  if (matches.length !== 1) return html;
  const article = matches[0][0];
  const actions = [...article.matchAll(/<a class="action" href="(\/(?:en\/)?contact\/)" data-conversion-event="quote_click" data-conversion-service="site"[^>]*>([^<>]+) →<\/a>/g)];
  if (actions.length !== 2 || actions.some((a,i) => a[2] !== previous[lang][i])) return html;
  const [first, last] = actions;
  const nextParagraph = article.slice(first.index + first[0].length).match(/^(\s*)(<p\b[^>]*>)([^<]+)<\/p>/);
  if (!nextParagraph || (lang === 'fr' && nextParagraph[3] !== restriction)) return html;
  const secondary = article.slice(last.index + last[0].length).match(/^(\s*)(<p\b[^>]*>)([^<>]+)(<a href="(\/(?:en\/)?contact\/)"[^>]*>)([^<>]+)<\/a>\.<\/p>/);
  if (!secondary || secondary[5] !== last[1] || secondary[3] !== previous[lang][2] || secondary[6] !== previous[lang][3]) return html;
  const copy = individualQuoteCopy[lang];
  const render = (action, label) => action[0].replace('href="' + action[1] + '"', 'href="' + individualQuoteHref + '"').replace('>' + action[2] + ' →', '>' + label + ' →');
  let next = article.replace(last[0] + secondary[0], () => render(last, copy.secondary) +
    secondary[1] + secondary[2] + copy.contactText + ' ' + secondary[4] + copy.contactLabel + '</a>.</p>');
  const paragraph = nextParagraph[2] + copy.instructions + '</p>';
  next = next.replace(first[0] + nextParagraph[0], () => render(first, copy.primary) + nextParagraph[1] + paragraph +
    (lang === 'fr' ? '' : nextParagraph[0]));
  return html.replace(article, () => next);
}
