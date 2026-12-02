import assert from 'node:assert/strict';
import {test} from 'node:test';
import {parse} from 'parse5';
import {
  applyRegionalMobileOffers, regionalMobileCopy, regionalMobileOfferSchema,
  regionalMobileRoutes, regionalMobileTranslations,
} from './regional-mobile-offers.mjs';
import {priceTiers} from '../src/data/pricing.mjs';

const origin = 'https://flex-web.fr';
const priceQuestion = "Quel est le prix d'une application mobile à Annecy ?";
const coverageQuestion = 'FLEX-WEB intervient-il à Annecy ?';
const timetableQuestion = "Quand projetons-nous le premier essai ?";
const old = 'Proposition initiale.';
const questions = [priceQuestion,coverageQuestion,timetableQuestion];

function fixture(route) {
  const page = origin + route;
  const graph = {'@context':'https://schema.org','@graph':[
    {'@type':'WebPage',url:page,description:old},
    {'@type':'Service',url:page,description:old,offers:{name:'Sur devis'},areaServed:{name:'Annecy'}},
    {'@type':'FAQPage',mainEntity:questions.map(name=>({'@type':'Question',name,acceptedAnswer:{'@type':'Answer',text:old}}))},
  ]};
  return '<html lang="fr"><head><link rel="canonical" href="'+page+'">' +
    ['name="description"','property="og:description"','name="twitter:description"'].map(key=>'<meta '+key+' content="'+old+'">').join('') +
    '<script type="application/ld+json">'+JSON.stringify(graph)+'</script></head>' +
    '<body><header><a href="/demarrer/?service=automation">Devis gratuit</a></header><main><div><h1>Titre</h1><p>Introduction.</p>' +
    '<section><h2>En bref</h2><p>Ancien résumé.</p></section>' +
    questions.map(q=>'<details><summary>'+q+' <span>▼</span></summary><p>'+old+'</p></details>').join('') +
    '<aside><h2>Vous souhaitez une application mobile à Annecy ?</h2><a href="/creation-site-internet-annecy/">Voir les sites</a><a href="/contact/?service=application">Demander un devis</a></aside>' +
    '</div></main><footer>Coordonnées</footer></body></html>';
}

function nodes(root, fn) {
  const all = fn(root) ? [root] : [];
  return all.concat(...(root.childNodes || []).map(n=>nodes(n,fn)));
}
const attr = (n,k) => n.attrs?.find(a=>a.name===k)?.value;
const textOf = node => node.nodeName === '#text' ? node.value : (node.childNodes || []).map(textOf).join('');

test('only the seven French local mobile pages receive pricing',()=>{
  const slugs = ['aix-les-bains','albertville','annecy','chambery','haute-savoie','sallanches','savoie'];
  assert.deepEqual(regionalMobileRoutes,slugs.map(slug=>'/creation-application-mobile-'+slug+'/'));
  for(const path of ['/','/creation-site-internet-annecy/','/creation-application-mobile/','/applications/suisse-romande/','/demarrer/application/','/creation-application-mobile-lyon/']){
    assert.equal(applyRegionalMobileOffers('Original',path),'Original',path);
  }
  assert.throws(()=>applyRegionalMobileOffers(fixture(regionalMobileRoutes[0]),regionalMobileRoutes[1]),/Expected values to be strictly equal/);
});

test('each tier has a dedicated quote, the same VAT-inclusive budget in HTML and structured data, and an English reading',()=>{
  for(const route of regionalMobileRoutes){
    const original = fixture(route), rendered = applyRegionalMobileOffers(original,route);
    assert.equal(applyRegionalMobileOffers(rendered,route),rendered);
    const doc = parse(rendered);
    const section = nodes(doc,n=>attr(n,'id')==='budgets-application-mobile')[0];
    const translations = regionalMobileTranslations(route);
    const texts = nodes(section,n=>n.nodeName==='#text').map(n=>n.value.trim()).filter(Boolean);
    assert.ok(texts.length>10);
    for(const text of texts)assert.ok(translations[text],text);
    const ctas = nodes(section,n=>attr(n,'data-conversion-event')==='quote_click');
    assert.equal(ctas.length,3);
    const schema = JSON.parse(textOf(nodes(doc,n=>n.tagName==='script')[0]))['@graph'];
    const service = schema.find(n=>n['@type']==='Service');
    assert.deepEqual(service.areaServed,{name:'Annecy'});
    assert.deepEqual(service.offers,regionalMobileOfferSchema());
    for(const [i,tier] of priceTiers.mobile.entries()){
      const link = '/demarrer/application/?offre='+tier.id;
      assert.equal(attr(ctas[i],'href'),link);
      assert.equal(attr(ctas[i],'data-conversion-service'),'application');
      const offer = service.offers[i], spec = offer.priceSpecification;
      assert.equal(offer.url,origin+link);
      assert.ok(offer.description.includes(tier.price.fr) && texts.includes(tier.price.fr));
      assert.equal(spec.valueAddedTaxIncluded,true);
      assert.equal(spec.priceCurrency,'EUR');
      assert.equal(spec.minPrice,tier.min);
      assert.equal(spec.maxPrice,tier.max);
      if(tier.above)assert.equal(spec.description,'Au-delà de 9 990 € TTC');
    }
    const proof = nodes(section,n=>n.tagName==='a'&&attr(n,'href')==='/realisations/footnation/');
    assert.equal(proof.length,1);
    assert.match(textOf(proof[0]),/FLEX IMMO pour iPhone et iPad/);
    const aside = nodes(doc,n=>n.tagName==='aside')[0];
    const action = nodes(aside,n=>attr(n,'data-conversion-event')==='quote_click')[0];
    assert.equal(attr(action,'href'),'/demarrer/application/');
    assert.ok(translations[textOf(action)]);
    for(const stable of ['<header><a href="/demarrer/?service=automation">Devis gratuit</a></header>','<p>Introduction.</p>','<a href="/creation-site-internet-annecy/">Voir les sites</a>','<footer>Coordonnées</footer>'])assert.ok(rendered.includes(stable));
  }
});

test('the visible FAQ and search metadata agree with the page graph',()=>{
  const route = '/creation-application-mobile-annecy/';
  const doc = parse(applyRegionalMobileOffers(fixture(route),route));
  const graph = JSON.parse(textOf(nodes(doc,n=>n.tagName==='script')[0]))['@graph'];
  const faq = graph.find(n=>n['@type']==='FAQPage');
  const copy = regionalMobileCopy(route), en = regionalMobileCopy(route,'en');
  const translations = regionalMobileTranslations(route);
  const answers = [copy.priceAnswer,copy.coverageAnswer,old];
  assert.deepEqual(nodes(doc,n=>n.tagName==='details').map(detail=>textOf(nodes(detail,n=>n.tagName==='p')[0])),answers);
  assert.deepEqual(faq.mainEntity.map(q=>q.acceptedAnswer.text),answers);
  assert.ok(copy.priceAnswer.includes('uniquement web')&&copy.coverageAnswer.includes('les particuliers à Annecy'));
  assert.equal(translations[copy.priceAnswer],en.priceAnswer);
  assert.equal(translations[copy.coverageAnswer],en.coverageAnswer);
  assert.equal(translations[copy.description],en.description);
  assert.deepEqual(nodes(doc,n=>n.tagName==='meta').map(n=>attr(n,'content')),Array(3).fill(copy.description));
  assert.equal(graph[0].description,copy.description);
  assert.equal(graph[1].description,copy.description);
  assert.equal((applyRegionalMobileOffers(fixture(route),route).match(/<h1>/g)||[]).length,1);
});

test('fail on ambiguous commercial content instead of patching the wrong area',()=>{
  const route=regionalMobileRoutes[0];
  const duplicate = fixture(route).replace('</aside>','<a href="/contact/?service=application">Deuxième lien</a></aside>');
  assert.throws(()=>applyRegionalMobileOffers(duplicate,route),/Expected one application quote link/);
  const inconsistent = fixture(route).replace('FLEX-WEB intervient-il à Annecy ?','Autre question');
  assert.throws(()=>applyRegionalMobileOffers(inconsistent,route),/structured FAQ/);
});
