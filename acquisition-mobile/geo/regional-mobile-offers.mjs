import assert from 'node:assert/strict';
import {parse} from 'parse5';
import {priceTiers} from '../src/data/pricing.mjs';
import {regionalMobileLocations} from '../../src/data/regional-mobile-locations.mjs';

const origin = 'https://flex-web.fr';
export const regionalMobileQuote = '/demarrer/application/';
const prefix = '/creation-application-mobile-';
export const regionalMobileRoutes = Object.keys(regionalMobileLocations).map(slug => prefix + slug + '/');
const blockId = 'budgets-application-mobile';
const tierHref = tier => regionalMobileQuote + '?offre=' + tier.id;
const escape = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const newPrice = priceTiers.mobile[0].min;
const startFr = new Intl.NumberFormat('fr-FR').format(newPrice).replaceAll('\u202f',' ');
const startEn = new Intl.NumberFormat('en-GB').format(newPrice);
const budgetList = lang => priceTiers.mobile.map(tier => tier.name[lang] + ' (' + tier.price[lang] + ')').join(', ');
const tierAction = (tier, lang) => (lang === 'fr' ? 'Demander un devis ' : 'Request a quote for ') + tier.name[lang];

export function regionalMobileCopy(route, lang = 'fr') {
  assert.ok(regionalMobileRoutes.includes(route), 'Unknown local mobile route: ' + route);
  const slug = route.slice(prefix.length,-1);
  const name = regionalMobileLocations[slug];
  const place = (['savoie','haute-savoie'].includes(slug) ? 'en ' : 'à ') + name;
  if (lang === 'en') return {
    heading: 'What budget should I plan for an iOS and Android app?',
    audience: 'For a business app, describe the task your team or customers need to complete. For a personal project, describe what someone should be able to do the first time they open the app.',
    terms: 'Each estimate covers iOS and Android. Your quote sets out the screens, device testing, schedule and any store or hosting fees.',
    proof: 'See FootNation, published by FLEX IMMO for iPhone and iPad',
    cta: 'Request a quote for my app',
    description: 'Flex-Web develops iOS and Android apps for businesses and individuals in ' + name + '. Budgets start at €' + startEn + ' including VAT.',
    summary: 'Flex-Web develops mobile and web apps for businesses and individuals in ' + name + '. Your quote covers the features, testing and deployment your project needs.',
    priceAnswer: 'For an iOS and Android app, the indicative budgets are ' + budgetList('en') + '. A quote confirms the scope and any additional costs. Web-only apps are priced separately.',
    coverageAnswer: 'Yes. From Voglans in Savoie, Flex-Web works with businesses and individuals in ' + name + '. Meetings and demos can take place remotely. Project arrangements are agreed at the outset.',
  };
  assert.equal(lang,'fr');
  return {
    heading: 'Quel budget prévoir pour une application iOS et Android ?',
    audience: 'Pour une entreprise, décrivez la tâche que votre équipe ou vos clients doivent accomplir. Pour un projet personnel, décrivez ce que vous souhaitez permettre à un utilisateur dès sa première visite.',
    terms: 'Chaque fourchette couvre iOS et Android. Le devis précise les écrans, les tests sur appareils, le calendrier et les éventuels frais de boutique ou d’hébergement.',
    proof: 'Découvrir FootNation, publiée par FLEX IMMO pour iPhone et iPad',
    cta: 'Demander un devis pour mon application',
    description: 'Flex-Web développe des applications iOS et Android pour les entreprises et les particuliers ' + place + '. Les budgets démarrent à ' + startFr + ' € TTC.',
    summary: 'Flex-Web développe des applications mobiles et web pour les entreprises et les particuliers ' + place + '. Le devis précise les fonctions, les tests et le déploiement adaptés à votre projet.',
    priceAnswer: 'Pour une application iOS et Android, les budgets indicatifs sont ' + budgetList('fr') + '. Le devis confirme le périmètre et les frais éventuels. Une application uniquement web se chiffre séparément.',
    coverageAnswer: 'Oui. Depuis Voglans en Savoie, Flex-Web accompagne les entreprises et les particuliers ' + place + '. Les échanges et les démonstrations peuvent se faire à distance. Les modalités sont convenues au démarrage.',
  };
}

export function regionalMobileTranslations(route) {
  const fr = regionalMobileCopy(route), en = regionalMobileCopy(route,'en');
  const translations = Object.fromEntries(Object.keys(fr).map(key => [fr[key], en[key]]));
  for (const tier of priceTiers.mobile) {
    for (const pair of [tier.name,tier.scope,tier.price]) translations[pair.fr] = pair.en;
    translations[tierAction(tier,'fr')] = tierAction(tier,'en');
  }
  return translations;
}

export function regionalMobileOfferSchema() {
  return priceTiers.mobile.map(tier => {
    const priceSpecification = {'@type':'PriceSpecification',priceCurrency:'EUR',valueAddedTaxIncluded:true};
    if (tier.min !== undefined) priceSpecification.minPrice = tier.min;
    if (tier.max !== undefined) priceSpecification.maxPrice = tier.max;
    // Premium starts strictly above the Business range, without an inclusive minimum.
    if (tier.above !== undefined) priceSpecification.description = tier.price.fr;
    return {'@type':'Offer',name:tier.name.fr,description:tier.price.fr + '. ' + tier.scope.fr,
      priceSpecification, url:origin + tierHref(tier),seller:{'@id':origin + '/#organization'}};
  });
}

export function renderRegionalMobileOffers(route) {
  const copy = regionalMobileCopy(route);
  const items = priceTiers.mobile.map(tier =>
    '<li class="mt-4"><h3 class="font-semibold">' + escape(tier.name.fr) + '</h3><p><strong>' +
    escape(tier.price.fr) + '</strong></p><p>' + escape(tier.scope.fr) + '</p><a class="underline" href="' +
    tierHref(tier) + '" data-conversion-event="quote_click" data-conversion-service="application">' +
    escape(tierAction(tier,'fr')) + '</a></li>'
  ).join('');
  return '<section id="' + blockId + '" class="mt-8 rounded-2xl border p-6" aria-labelledby="' + blockId + '-titre">' +
    '<h2 id="' + blockId + '-titre" class="text-2xl font-semibold tracking-tight">' + copy.heading + '</h2>' +
    '<p class="mt-4 leading-relaxed">' + copy.audience + '</p><ul>' + items + '</ul>' +
    '<p class="mt-4 leading-relaxed">' + copy.terms + '</p><p class="mt-3"><a class="underline" href="/realisations/footnation/">' +
    copy.proof + '</a></p></section>';
}

const attr = (node,key) => node.attrs?.find(item => item.name === key)?.value;
const textOf = node => node.nodeName === '#text' ? node.value : (node.childNodes || []).map(textOf).join('');
function all(root, matches) {
  const found = [];
  function visit(node) {
    if (matches(node)) found.push(node);
    (node.childNodes || []).forEach(visit);
  }
  visit(root);
  return found;
}
function one(nodes, label) {
  assert.equal(nodes.length,1,'Expected one ' + label);
  return nodes[0];
}

// Patch only the named editorial elements. Preserve hydration, assets, unrelated JSON-LD and navigation.
export function applyRegionalMobileOffers(html, route) {
  if (!regionalMobileRoutes.includes(route)) return html;
  const doc = parse(html,{sourceCodeLocationInfo:true});
  const main = one(all(doc,n => n.tagName === 'main'),'main');
  const canonical = one(all(doc,n => n.tagName === 'link' && attr(n,'rel') === 'canonical'),'canonical');
  assert.equal(attr(canonical,'href'),origin + route);
  const copy = regionalMobileCopy(route), edits = [];
  function replace(start, end, value) {
    if (html.slice(start,end) !== value) edits.push({start,end,value});
  }
  function content(node,value) {
    replace(node.sourceCodeLocation.startTag.endOffset,node.sourceCodeLocation.endTag.startOffset,value);
  }
  function attribute(node,key,value) {
    if (attr(node,key) === value) return;
    const loc = node.sourceCodeLocation.attrs[key];
    assert.ok(loc,key);
    replace(loc.startOffset,loc.endOffset,key + '="' + escape(value) + '"');
  }

  const blocks = all(main,n => attr(n,'id') === blockId);
  const markup = renderRegionalMobileOffers(route);
  if (blocks.length) {
    const loc = one(blocks,blockId).sourceCodeLocation;
    replace(loc.startOffset,loc.endOffset,markup);
  } else {
    const h1 = one(all(main,n => n.tagName === 'h1'),'page heading');
    const intro = h1.parentNode.childNodes.filter(n => n.tagName === 'p')[0];
    assert.ok(intro,'Missing introductory paragraph');
    const after = intro.sourceCodeLocation.endOffset;
    replace(after,after,markup);
  }

  const descriptionTags = all(doc,n => n.tagName === 'meta' && [attr(n,'property'),attr(n,'name')].some(v=>['description','og:description','twitter:description'].includes(v)));
  assert.equal(descriptionTags.length,3,'Expected search and social descriptions');
  descriptionTags.forEach(node => attribute(node,'content',copy.description));
  const summaryHeading = all(main,n => n.tagName === 'h2' && textOf(n).trim() === 'En bref');
  if (summaryHeading.length) content(one(all(one(summaryHeading,'summary heading').parentNode,n=>n.tagName==='p'),'summary'),escape(copy.summary));

  const answers = new Map();
  for (const [prefix,answer] of [["Quel est le prix d'une application mobile ",copy.priceAnswer],['FLEX-WEB intervient-il ',copy.coverageAnswer]]) {
    const summary = one(all(main,n => n.tagName === 'summary' && textOf(n).trim().startsWith(prefix)),prefix);
    const question = textOf(summary).trim().replace(/\s*▼\s*$/u,'').trim();
    answers.set(question,answer);
    content(one(all(summary.parentNode,n=>n.tagName==='p'),'visible FAQ answer'),escape(answer));
  }
  const scripts = all(doc,n=>n.tagName==='script'&&attr(n,'type')==='application/ld+json');
  const graphs = scripts.map(node => ({node,value:JSON.parse(textOf(node))}));
  const graph = one(graphs.filter(g=>g.value['@graph']?.some(n=>n['@type']==='Service'&&n.url===origin+route)),'page service graph');
  const entities = graph.value['@graph'];
  const service = one(entities.filter(n=>n['@type']==='Service'&&n.url===origin+route),'service');
  const page = one(entities.filter(n=>n['@type']==='WebPage'&&n.url===origin+route),'WebPage');
  const faq = one(entities.filter(n=>n['@type']==='FAQPage'),'FAQPage');
  service.description = page.description = copy.description;
  service.offers = regionalMobileOfferSchema();
  for (const [question,answer] of answers) {
    const item = one(faq.mainEntity.filter(q=>q.name===question),'structured FAQ: '+question);
    item.acceptedAnswer.text = answer;
  }
  content(graph.node,JSON.stringify(graph.value).replaceAll('<','\\u003c'));
  const quoteHeading = one(all(main,n=>n.tagName==='h2' && textOf(n).trim().startsWith('Vous souhaitez une application mobile ')),'application quote heading');
  const aside = quoteHeading.parentNode;
  assert.equal(aside.tagName,'aside','Expected the editorial application quote section');
  const quoteTargets = ['/contact/?service=application','/demarrer/?service=application',regionalMobileQuote];
  const cta = one(all(aside,n=>n.tagName==='a' && quoteTargets.includes(attr(n,'href'))),'application quote link');
  attribute(cta,'href',regionalMobileQuote);
  content(cta,escape(copy.cta));
  const missing = [['data-conversion-event','quote_click'],['data-conversion-service','application']].filter(([key,value])=>{
    if (attr(cta,key) == null) return true;
    assert.equal(attr(cta,key),value);
    return false;
  });
  if (missing.length) {
    const point = cta.sourceCodeLocation.startTag.endOffset - 1;
    replace(point,point,missing.map(([key,value])=>' '+key+'="'+value+'"').join(''));
  }
  edits.sort((a,b)=>b.start-a.start);
  for (const e of edits) html = html.slice(0,e.start) + e.value + html.slice(e.end);
  return html;
}
