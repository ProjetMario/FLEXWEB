import assert from 'node:assert/strict';
import {parse} from 'parse5';
import {renderAndroidProof} from '../../src/data/android-proof.mjs';
import {priceTiers} from '../../src/data/pricing.mjs';

export const offerPriceRoutes = [
  '/creation-site-internet/', '/creation-application-mobile/', '/pricing/',
  '/en/websites/', '/en/applications/', '/en/pricing/',
];
export const mobileBudgetLinkRoutes = offerPriceRoutes.filter(route =>
  route.endsWith('/pricing/') || route.includes('application'));

const copy = {
  fr: {
    web: 'Sites internet', mobile: 'Applications mobiles iOS et Android',
    proof: 'FootNation, notre application publiée par FLEX IMMO pour iPhone et iPad.',
    screens: 'Voir les écrans', store: 'Voir sur l’App Store',
    mobileNote: 'Les budgets couvrent iOS et Android. Le devis fixe les fonctions, les tests, le calendrier et les éventuels frais de boutique ou d’hébergement.',
    webNote: 'Paiement unique. Le devis précise les pages, l’hébergement et les éventuelles options de suivi.',
  },
  en: {
    web: 'Websites', mobile: 'iOS and Android mobile apps',
    proof: 'FootNation is our iPhone and iPad app, published by FLEX IMMO.',
    screens: 'Explore the app screens', store: 'View on the App Store',
    mobileNote: 'The budget bands cover both iOS and Android. Your quote sets out features, testing, timing and any store or hosting fees.',
    webNote: 'One-time setup. Your quote details the pages, hosting and any optional support.',
  },
};

const style = `<style data-price-comparison-style>
.fw-prices{color:#1d1d1f;text-align:start;margin:1.25rem 0;max-width:68rem}
.fw-prices section{background:transparent;padding:0;margin:0}
.fw-prices section+section{margin-top:1.35rem}
.fw-prices .fw-price-heading{font:650 1.07rem/1.4 system-ui,sans-serif;letter-spacing:-.015em;color:#1d1d1f;margin:0 0 .55rem}
.fw-prices .fw-price-list{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.5rem}
.fw-prices .fw-price-list li{display:block;min-width:0;border:1px solid #d2d2d7;border-radius:.8rem;background:#fff;padding:.65rem .7rem;line-height:1.35}
.fw-prices .fw-price-list strong,.fw-prices .fw-price-list span{display:block}
.fw-prices .fw-price-list strong{font:650 clamp(1rem,1.45vw,1.4rem)/1.15 system-ui,sans-serif;letter-spacing:-.035em;margin:.12rem 0 .35rem;text-wrap:balance}
.fw-prices .fw-price-list span{font:550 .85rem/1.35 system-ui,sans-serif;color:#444449}
.fw-prices .fw-price-list small{display:block;font:.81rem/1.4 system-ui,sans-serif;color:#45454a}
.fw-prices .fw-price-note,.fw-prices .fw-price-proof{max-width:74ch;font:.88rem/1.5 system-ui,sans-serif;color:#444449;margin:.6rem 0 0}
.fw-prices .fw-choose{display:inline-block;margin-top:.25rem;padding-block:.22rem;font:600 .82rem/1.4 system-ui,sans-serif;color:#005ba6;text-decoration:underline;text-underline-offset:.15em}.fw-prices .fw-price-proof a{color:#005ba6;text-decoration:underline;text-underline-offset:.15em;display:inline-block}
@media(max-width:600px){.fw-prices .fw-price-list{grid-template-columns:1fr;gap:0}.fw-prices .fw-price-list li{border:0;border-top:1px solid #d2d2d7;border-radius:0;background:transparent;padding:.45rem 0;display:grid;grid-template-columns:minmax(4.5rem,.75fr) minmax(0,1.55fr);gap:.12rem .6rem;align-items:baseline}.fw-prices .fw-price-list strong{margin:0;text-wrap:initial}.fw-prices .fw-price-list small,.fw-prices .fw-choose{grid-column:2}.fw-prices .fw-price-list li:last-child{border-bottom:1px solid #d2d2d7}}
@media(max-width:365px){
  html:lang(en) body:has(.fw-prices#budgets) .site-bar{padding-inline:.45rem;gap:.25rem}
  html:lang(en) body:has(.fw-prices#budgets) .site-bar .brand{gap:.3rem;font-size:.9rem}
  html:lang(en) body:has(.fw-prices#budgets) .site-bar .brand img{width:28px;height:28px}
  html:lang(en) body:has(.fw-prices#budgets) .site-bar :is(.quote,.menu summary){min-height:44px;font-size:.82rem}
  html:lang(en) body:has(.fw-prices#budgets) .site-bar .quote{padding-inline:.58rem}
  html:lang(en) body:has(.fw-prices#budgets) .site-bar .menu summary{padding-inline:0}
}
</style>`;

const escapeHTML = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function chooseWebsite(tier,lang,legacyQuoteFlow,contactPath) {
  // The older form offers two website SKUs. Route the custom Premium brief to
  // the existing contact form rather than preselecting a different paid product.
  const contact = legacyQuoteFlow && tier.id==='premium';
  const plan = legacyQuoteFlow && tier.id==='business' ? 'visibilite' : tier.id;
  const href = contact ? contactPath : '/demarrer/?service=site&amp;offre='+plan;
  const action = contact ? (lang==='fr'?'Demander un devis ':'Request a quote for ') : (lang==='fr'?'Choisir ':'Choose ');
  return '<a class="fw-choose" href="'+href+'" data-conversion-event="quote_click" data-conversion-service="site">'+action+tier.name[lang]+'</a>';
}
const mobileNameId = tier => 'fw-mobile-name-'+tier.id;
const mobileQuotePath = tier => '/demarrer/application/?offre='+tier.id;
function chooseMobile(tier,lang,nameId) {
  const id='fw-mobile-quote-'+tier.id;
  // Both labels already have reviewed translations in the reading tool.
  const label=lang==='fr'?'Demander un devis':'Request a quote';
  return '<a id="'+id+'" class="fw-choose" href="'+mobileQuotePath(tier)+'" aria-labelledby="'+id+' '+escapeHTML(nameId)+'" data-conversion-event="quote_click" data-conversion-service="application">'+label+'</a>';
}
function group(kind,lang,route,{legacyQuoteFlow,caseStudyAvailable,contactPath}) {
  const t = copy[lang];
  const items = priceTiers[kind].map(tier => {
    const mobile=kind==='mobile';
    const nameId=mobileNameId(tier);
    const link=mobile?chooseMobile(tier,lang,nameId):chooseWebsite(tier,lang,legacyQuoteFlow,contactPath);
    return '<li><span'+(mobile?' id="'+nameId+'"':'')+'>'+tier.name[lang]+'</span><strong>'+tier.price[lang]+'</strong><small>'+escapeHTML(tier.scope[lang])+'</small>'+link+'</li>';
  }).join('');
  const casePath=lang==='fr'?'/realisations/footnation/':'/en/case-studies/footnation/';
  const screens=caseStudyAvailable?'<a href="'+casePath+'">'+t.screens+'</a> · ':'';
  const proof = kind === 'mobile' ? '<p class="fw-price-proof">'+t.proof+' '+screens+'<a href="https://apps.apple.com/fr/app/footnation/id6803557829">'+t.store+'</a></p>' : '';
  return '<section aria-labelledby="fw-prices-'+kind+'"><h2 class="fw-price-heading" id="fw-prices-'+kind+'">'+t[kind]+'</h2><ul class="fw-price-list">'+items+'</ul><p class="fw-price-note">'+t[kind+'Note']+'</p>'+proof+(kind === 'mobile' ? renderAndroidProof(route) : '')+'</section>';
}

function offersMarkup(kinds,lang,route,options) {
  const target = route.endsWith('/pricing/') ? '' : kinds[0]==='mobile' ? 'budgets' : 'offres';
  return '<div class="fw-prices" data-offer-price-comparison'+(target?' id="'+target+'"':'')+'>' +kinds.map(kind=>group(kind,lang,route,options)).join('')+'</div>';
}

function offerSchema(kind,lang) {
  return priceTiers[kind].map(tier=>{
    const unit = {'@type':'PriceSpecification',priceCurrency:'EUR',valueAddedTaxIncluded:true};
    if(tier.amount) unit.price=tier.amount;
    if(tier.min) unit.minPrice=tier.min;
    if(tier.max) unit.maxPrice=tier.max;
    // Above €9,990 is an open interval; do not publish an inclusive minimum here.
    if(tier.above) unit.description=tier.price[lang];
    const family=kind==='mobile' ? (lang==='fr'?'/creation-application-mobile/':'/en/applications/') : (lang==='fr'?'/creation-site-internet/':'/en/websites/');
    return {'@type':'Offer',name:copy[lang][kind]+' · '+tier.name[lang],description:tier.price[lang]+'. '+tier.scope[lang],priceSpecification:unit,
      url:'https://flex-web.fr'+family,seller:{'@id':'https://flex-web.fr/#organization'}};
  });
}

function attr(node,name){return node.attrs?.find(a=>a.name===name)?.value;}
function nodesOf(node,matches,found=[]) {
  if(matches(node)) found.push(node);
  for(const child of node.childNodes??[]) nodesOf(child,matches,found);
  return found;
}
const textOf = node => node.value ?? (node.childNodes??[]).map(textOf).join('');
const hasClass = (node,name)=>attr(node,'class')?.split(/\s+/).includes(name);

// Apply only the links to an already published comparison; keep archived HTML
// and later changes to pricing, copy, schema and other calls to action intact.
export function applyMobileBudgetLinks(html,route) {
  if(!mobileBudgetLinkRoutes.includes(route)) return html;
  const doc=parse(html,{sourceCodeLocationInfo:true});
  const lang=route.startsWith('/en/')?'en':'fr';
  const canonical=nodesOf(doc,n=>n.tagName==='link' && attr(n,'rel')==='canonical');
  assert.deepEqual(canonical.map(n=>attr(n,'href')),['https://flex-web.fr'+route],'Unexpected canonical: '+route);
  const comparisons=nodesOf(doc,n=>attr(n,'data-offer-price-comparison')!==undefined);
  assert.equal(comparisons.length,1,'Missing or ambiguous comparison: '+route);
  const sections=nodesOf(comparisons[0],n=>n.tagName==='section' && attr(n,'aria-labelledby')==='fw-prices-mobile');
  assert.equal(sections.length,1,'Missing mobile budgets: '+route);
  const cards=nodesOf(sections[0],n=>n.tagName==='li');
  assert.equal(cards.length,priceTiers.mobile.length,'Unexpected mobile cards: '+route);
  const insertions=[];
  for(const tier of priceTiers.mobile) {
    const names=cards.flatMap(card=>card.childNodes.filter(n=>n.tagName==='span' && textOf(n).trim()===tier.name[lang]));
    assert.equal(names.length,1,'Missing or ambiguous mobile package: '+tier.id);
    const name=names[0],card=name.parentNode;
    const links=nodesOf(card,n=>n.tagName==='a' && attr(n,'href')===mobileQuotePath(tier));
    if(links.length) {
      assert.equal(links.length,1,'Duplicate mobile quote link: '+tier.id);
      continue;
    }
    const nameId=attr(name,'id')??mobileNameId(tier);
    if(!attr(name,'id')) {
      assert.equal(nodesOf(doc,n=>attr(n,'id')===nameId).length,0,'Duplicate mobile package ID: '+nameId);
      insertions.push([name.sourceCodeLocation.startTag.endOffset-1,' id="'+nameId+'"']);
    }
    insertions.push([card.sourceCodeLocation.endTag.startOffset,chooseMobile(tier,lang,nameId)]);
  }
  for(const [at,markup] of insertions.sort(([a],[b])=>b-a)) {
    html=html.slice(0,at)+markup+html.slice(at);
  }
  return html;
}

export function applyOfferPricing(html, route, {legacyQuoteFlow=false,caseStudyAvailable=true,contactPath} = {}) {
  if(!offerPriceRoutes.includes(route)) return html;
  const en=route.startsWith('/en/'), lang=en?'en':'fr', pricing=route.endsWith('/pricing/');
  const kinds=pricing?['web','mobile']:[route.includes('application')?'mobile':'web'];
  const doc=parse(html,{sourceCodeLocationInfo:true});
  const edits=[];
  const replace=(start,end,markup)=>edits.push({start,end,markup});
  const all=predicate=>nodesOf(doc,predicate);
  const head=all(n=>n.tagName==='head')[0];
  const h1=all(n=>n.tagName==='h1');
  assert.equal(h1.length,1,'Unexpected headline on '+route);
  // Keep the primary CTA immediately accessible, then display prices before any long project content.
  let hero=h1[0].parentNode;
  while(hero && !hasClass(hero,'offer-intro') && !hasClass(hero,'hero-grid') && !['header','main'].includes(hero.tagName)) hero=hero.parentNode;
  const introduction=hero && hero.tagName!=='main' ? (hasClass(hero,'hero-grid') ? h1[0].parentNode : hero) : null;
  const siblings=h1[0].parentNode.childNodes;
  const firstParagraph=siblings.slice(siblings.indexOf(h1[0])+1).find(n=>n.tagName==='p');
  const heroEnd=introduction?.sourceCodeLocation.endTag.startOffset ?? (firstParagraph??h1[0]).sourceCodeLocation.endOffset;
  const at = (node,markup) => replace(node.sourceCodeLocation.startOffset,node.sourceCodeLocation.endOffset,markup);
  const contents = (node,markup) => replace(node.sourceCodeLocation.startTag.endOffset,node.sourceCodeLocation.endTag.startOffset,markup);
  const summary = all(n=>attr(n,'data-offer-price-comparison')!==undefined)[0];
  const offers = offersMarkup(kinds,lang,route,{legacyQuoteFlow,caseStudyAvailable,contactPath:contactPath??(en?'/en/contact/':'/contact/')});
  // On the raw Astro hubs, the proof is beside the original offer or case study.
  // The replacement comparison includes it beside the two storefront links.
  if (!summary && !pricing && kinds[0] === 'mobile') {
    for (const proof of all(n => attr(n,'data-footnation-android-proof') !== undefined)) at(proof,'');
  }
  if(summary) at(summary,offers);
  else replace(heroEnd,heroEnd,offers);
  const existingStyle=all(n=>attr(n,'data-price-comparison-style')!==undefined)[0];
  if(existingStyle) at(existingStyle,style);
  else replace(head.sourceCodeLocation.endTag.startOffset,head.sourceCodeLocation.endTag.startOffset,style);

  if(route==='/pricing/') {
    const premium=priceTiers.web.find(tier=>tier.id==='premium');
    const fixedPrice=premium.min+' € TTC';
    const card=all(n=>n.tagName==='article' && nodesOf(n,h=>h.tagName==='h2' && textOf(h).trim()===premium.name.fr).length)[0];
    const price=card && nodesOf(card,n=>n.tagName==='p' && textOf(n).replace(/\s+/gu,' ').trim()===fixedPrice)[0];
    if(price) {
      // The archived card renders TTC in a separate span. Preserve that markup.
      const position=price.sourceCodeLocation.startTag.endOffset;
      replace(position,position,'Dès ');
    }
  }

  if(pricing) {
    const title=en?'Website and mobile app prices | Flex-Web':'Tarifs des sites internet et des applications mobiles | Flex-Web';
    const description=en?'Compare three website packages from €299 and three iOS and Android app budgets from €1,990, including VAT. The quote confirms the features and costs.':'Comparez trois formules de sites internet dès 299 € TTC et trois budgets iOS et Android dès 1 990 € TTC. Le devis précise les fonctions et les frais.';
    contents(h1[0],en?'Website and mobile app prices':'Tarifs des sites internet et des applications mobiles');
    const titleNode=all(n=>n.tagName==='title')[0];
    if(titleNode) contents(titleNode,title);
    for(const node of all(n=>n.tagName==='meta')) {
      const field=attr(node,'property')||attr(node,'name');
      const range=node.sourceCodeLocation.attrs?.content;
      if(range && ['description','og:description','twitter:description','og:title','twitter:title'].includes(field)){
        replace(range.startOffset,range.endOffset,'content="'+escapeHTML(field.endsWith('title')?title:description)+'"');
      }
    }
  }
  // Keep richer inclusions and existing quote links in the detailed pricing section.
  // On service pages the comparison supersedes the previous short price-only list.
  if(!summary) {
    if(!pricing) {
      const anchor=kinds[0]==='mobile'?'budgets':'offres';
      const oldTarget=all(n=>attr(n,'id')===anchor)[0]?.sourceCodeLocation.attrs.id;
      if(oldTarget) replace(oldTarget.startOffset,oldTarget.endOffset,'id="offer-details"');
    }
    const oldCards=all(n=>hasClass(n,'mobile-budgets')||hasClass(n,'web-plans'))[0];
    if(oldCards) at(oldCards,'');
    if(route==='/en/websites/') {
      const table=all(n=>n.tagName==='table' && textOf(n).includes('A concise presentation'))[0];
      if(table) at(table,'');
    }
    if(route==='/en/applications/') {
      const budget=all(n=>attr(n,'id')==='budgets')[0];
      const list=budget && nodesOf(budget,n=>n.tagName==='ul')[0];
      if(list) at(list,'');
    }
    if(route==='/pricing/') {
      const web=all(n=>attr(n,'id')==='devis')[0];
      if(web) {
        const grid=nodesOf(web,n=>hasClass(n,'grid'))[0];
        if(grid){
          const {startOffset,endOffset}=grid.sourceCodeLocation;
          replace(startOffset,startOffset,'<details><summary>Comparer les prestations web en détail</summary>');
          replace(endOffset,endOffset,'</details>');
        }
      }
      const apps=all(n=>attr(n,'id')==='applications')[0];
      const grid=apps && nodesOf(apps,n=>hasClass(n,'grid') && nodesOf(n,c=>c.tagName==='article').length===3)[0];
      if(grid) at(grid,'');
    }
    if(route==='/en/pricing/') {
      // Leave CRM setup and custom automation in their existing table.
      for(const row of all(n=>n.tagName==='tr' && /Website up to 5 pages|Website with SEO and AI search optimisation/.test(textOf(n)))) at(row,'');
    }
    const oldHeading=!pricing && all(n=>n.tagName==='h2' && ['Quel budget prévoir ?','Quelle formule choisir ?','Which budget bands does Flex-Web offer?','Which package fits your needs?'].includes(textOf(n)))[0];
    if(oldHeading) contents(oldHeading,en?'What does the quote cover?':'Que précise votre devis ?');
    if(route==='/creation-site-internet/') {
      const compare=all(n=>n.tagName==='a'&&attr(n,'href')==='#offres'&&textOf(n).includes('Comparer'))[0];
      const anchor=compare?.sourceCodeLocation.attrs.href;
      if(anchor) replace(anchor.startOffset,anchor.endOffset,'href="#fw-prices-web"');
    }
  }
  let hasCatalog=false;
  let legacyCatalog=false;
  const pricingServices=all(n=>n.tagName==='script' && attr(n,'data-price-comparison-services')!==undefined)[0];
  for(const script of all(n=>n.tagName==='script' && attr(n,'type')==='application/ld+json')) {
    const data=JSON.parse(textOf(script)), graph=data['@graph']??(Array.isArray(data)?data:[data]);
    let changed=false;
    for(const entry of graph){
      if(!pricing && entry['@type']==='Service' && entry['@id']?.startsWith('https://flex-web.fr'+route+'#')) {
        entry.offers=offerSchema(kinds[0],lang); changed=true;
      }
      if(pricing && entry['@type']==='OfferCatalog') {
        // This versioned intake catalogue is verified against the billing server.
        // Its exact SKUs and monthly options must remain stable across builds.
        if(entry.itemListElement?.some(offer=>offer.url?.includes('offre=visibilite'))) {
          hasCatalog=true;
          legacyCatalog=true;
          continue;
        }
        const options=(entry.itemListElement??[]).filter(o=>o.priceSpecification?.unitText || o.url?.includes('#options') || o.url?.includes('service=automation'));
        entry.name=en?'Website and mobile application prices':'Tarifs des sites internet et des applications mobiles';
        entry.itemListElement=[...kinds.flatMap(k=>offerSchema(k,lang)),...options];
        hasCatalog=true;changed=true;
      }
    }
    if(changed) replace(script.sourceCodeLocation.startTag.endOffset,script.sourceCodeLocation.endTag.startOffset,JSON.stringify(data).replaceAll('<','\\u003c'));
  }
  if(legacyCatalog) {
    const services=kinds.map(kind=>({
      '@type':'Service','@id':'https://flex-web.fr'+route+'#'+kind+'-pricing',
      name:copy[lang][kind],provider:{'@id':'https://flex-web.fr/#organization'},offers:offerSchema(kind,lang),
    }));
    const markup='<script type="application/ld+json" data-price-comparison-services>'+JSON.stringify({'@context':'https://schema.org','@graph':services})+'</script>';
    if(pricingServices) at(pricingServices,markup);
    else replace(head.sourceCodeLocation.endTag.startOffset,head.sourceCodeLocation.endTag.startOffset,markup);
  }
  if(pricing && !hasCatalog) {
    const catalog={'@context':'https://schema.org','@type':'OfferCatalog','@id':'https://flex-web.fr'+route+'#offers',name:lang==='en'?'Website and mobile application prices':'Tarifs des sites internet et des applications mobiles',itemListElement:kinds.flatMap(k=>offerSchema(k,lang))};
    replace(head.sourceCodeLocation.endTag.startOffset,head.sourceCodeLocation.endTag.startOffset,'<script type="application/ld+json">'+JSON.stringify(catalog)+'</script>');
  }
  for(const {start,end,markup} of edits.sort((a,b)=>b.start-a.start)) html=html.slice(0,start)+markup+html.slice(end);
  return html;
}
