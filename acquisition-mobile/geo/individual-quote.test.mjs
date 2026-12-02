import {test} from 'node:test';
import assert from 'node:assert/strict';
import {individualQuoteCopy, individualQuoteHref} from './individual-quote-copy.mjs';
import {applyIndividualQuote, isIndividualQuotePath} from './individual-quote.mjs';

const examples = {
  fr:{ slug:'paris-fr-75056',primary:'Écrire pour étudier mon projet',secondary:'Contacter Flex-Web',
    contact:'/contact/',prefix:'Vous pouvez également écrire à ',label:'Formulaire de contact',
    after:'Le formulaire de devis en ligne est actuellement réservé aux professionnels. Flex-Web accepte les projets de particuliers ; contactez-nous par e-mail pour préciser le périmètre et les conditions applicables.'},
  de:{ slug:'zurich-ch-261',primary:'Projekt über das Formular besprechen',secondary:'Flex-Web über das Kontaktformular erreichen',
    contact:'/en/contact/',prefix:'Oder schreiben Sie an ',label:'Kontaktformular (Englisch)',after:'Flex-Web betreut Privatpersonen und Unternehmen in der Schweiz auf Französisch und Englisch.'},
  it:{ slug:'lugano-ch-5192',primary:'Discutere il progetto tramite il modulo',secondary:'Contattare Flex-Web tramite il modulo',
    contact:'/en/contact/',prefix:'In alternativa, utilizzi il ',label:'modulo di contatto (inglese)',after:'Flex-Web assiste privati e aziende in Svizzera in francese e inglese.'},
};
function source(lang, path, item) {
  const action = label => '<a class="action" href="'+item.contact+'" data-conversion-event="quote_click" data-conversion-service="site" data-astro-cid-test>'+label+' →</a>';
  const outside = '<nav><a href="'+item.contact+'">Contact</a></nav>';
  return '<!DOCTYPE html><html lang="'+lang+'"><head><link rel="canonical" href="https://flex-web.fr'+path+'"><meta name="robots" content="noindex,follow"></head><body>'+
    outside+'<main><article><header>'+action(item.primary)+'<p class="terms">'+item.after+'</p></header>'+
    '<section>'+action(item.secondary)+'<p data-css>'+item.prefix+'<a href="'+item.contact+'" class="separate">'+item.label+'</a>.</p></section>'+
    '</article></main>'+outside+'</body></html>';
}

for (const [lang,item] of Object.entries(examples)) {
  test('two quote links and the separate contact action in '+lang,()=>{
    const path='/projets-sites/particuliers/'+item.slug+'/';
    const html=source(lang,path,item), updated=applyIndividualQuote(path,html), copy=individualQuoteCopy[lang];
    assert.equal(updated.split('href="'+individualQuoteHref+'"').length-1,2);
    assert.ok(updated.includes(copy.instructions));
    assert.ok(updated.includes('<p data-css>'+copy.contactText+' <a href="'+item.contact+'" class="separate">'+copy.contactLabel+'</a>.</p>'));
    assert.equal(updated.match(/<nav>[\s\S]*?<\/nav>/g).join(''),html.match(/<nav>[\s\S]*?<\/nav>/g).join(''));
    assert.equal(updated.includes(item.after),lang !== 'fr');
    assert.equal(applyIndividualQuote(path,updated),updated);
    const changed = html.replace(item.secondary, 'New editorial action');
    assert.equal(applyIndividualQuote(path,changed),changed);
    assert.equal(applyIndividualQuote(path.replace('particuliers','entreprises'),html),html);
  });
}
test('the regional reading pages may remain intentionally noindex',()=>{
  const path='/projets-sites/suisse/fr/particuliers/zurich-ch-261/';
  const html=source('fr',path,examples.fr),result=applyIndividualQuote(path,html);
  assert.notEqual(result,html);
  assert.equal(result.split('</head>')[0],html.split('</head>')[0]);
  for(const other of ['/projets-sites/particuliers/','/projets-sites/suisse/it/particuliers/paris-fr-75056/','/contact/','/demarrer/','/en/locations/websites/annecy-74010/']) {
    assert.equal(isIndividualQuotePath(other),false,other);
  }
  assert.equal(applyIndividualQuote(path,html.replace('href="https://flex-web.fr'+path,'href="https://example.net/archive')),html.replace('href="https://flex-web.fr'+path,'href="https://example.net/archive'));
});
