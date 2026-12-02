import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {parse} from 'parse5';
import {priceTiers} from '../src/data/pricing.mjs';
import {offerPriceRoutes} from '../redesign/offers/price-comparison.mjs';
import {choices,copy,quotePath} from './assistant.mjs';

export const assistantRoutes=[...offerPriceRoutes];
export const assetBytes=readFileSync(new URL('./assistant.mjs',import.meta.url));
export const ASSET_PATH='/assistant-offre/guide-'+createHash('sha256').update(assetBytes).digest('hex').slice(0,20)+'.mjs';
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const serialized=value=>escape(JSON.stringify(value));

const intros={
  '/creation-site-internet/':{fr:'Vous lancez une activité, cherchez des clients ou souhaitez connecter votre site à un CRM ? Trois réponses permettent de choisir une formule web ou mobile.',en:'Starting a business, looking for customers or connecting your site to a CRM? Answer three questions to find a website or mobile app package.'},
  '/creation-application-mobile/':{fr:'Une première version iOS et Android, des comptes utilisateurs ou un outil connecté : trois réponses permettent de repérer un budget adapté.',en:'A first iOS and Android release, user accounts or a connected tool: answer three questions to find a suitable budget range.'},
  '/pricing/':{fr:'Vous hésitez entre les formules ? Précisez le type de projet, à qui il est destiné et les fonctions souhaitées pour obtenir une première estimation.',en:'Comparing packages? Tell us what you want to build, who it is for and which features you need to see an initial estimate.'},
  '/en/websites/':{fr:'Vous lancez une activité, cherchez des clients ou souhaitez connecter votre site à un CRM ? Trois réponses permettent de choisir une formule web ou mobile.',en:'Starting a business, looking for customers or connecting your site to a CRM? Answer three questions to find a website or mobile app package.'},
  '/en/applications/':{fr:'Une première version iOS et Android, des comptes utilisateurs ou un outil connecté : trois réponses permettent de repérer un budget adapté.',en:'A first iOS and Android release, user accounts or a connected tool: answer three questions to find a suitable budget range.'},
  '/en/pricing/':{fr:'Vous hésitez entre les formules ? Précisez le type de projet, à qui il est destiné et les fonctions souhaitées pour obtenir une première estimation.',en:'Comparing packages? Tell us what you want to build, who it is for and which features you need to see an initial estimate.'},
};
const prices={site:{},application:{}};
for(const [service,tiers] of [['site',priceTiers.web],['application',priceTiers.mobile]]) {
  for(const {id,name,price,scope} of tiers) prices[service][id]={name,price,scope};
}

const style=`<style data-assistant-style>
.fw-assistant{box-sizing:border-box;max-width:68rem;min-width:0;margin:1rem 0;color:#1d1d1f;background:#fff;border:1px solid #d2d2d7;border-radius:.9rem;text-align:start;font:400 1rem/1.5 system-ui,sans-serif}
.fw-assistant>summary{padding:.75rem 1rem;cursor:pointer;font-weight:650;min-height:44px;box-sizing:border-box}
.fw-assistant .fw-assistant-body{padding:0 1rem 1rem;max-width:56rem}
.fw-assistant p{margin:.45rem 0 .7rem;font:inherit;color:inherit}
.fw-assistant form,.fw-assistant fieldset{display:block;margin:.75rem 0;padding:0;border:0;background:transparent;min-width:0;max-width:100%}
.fw-assistant legend{font-weight:650;margin-bottom:.15rem;float:none}
.fw-assistant label{display:flex;align-items:center;gap:.55rem;min-height:44px;width:fit-content;max-width:100%;cursor:pointer;color:inherit;font:inherit}
.fw-assistant input[type=radio]{margin:0;width:1.05rem;height:1.05rem;flex:0 0 auto;appearance:auto;accent-color:#005ba6}
.fw-assistant .fw-assistant-actions{display:flex;flex-wrap:wrap;align-items:center;gap:.25rem .9rem}
.fw-assistant button,.fw-assistant .fw-assistant-link{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;min-height:44px;padding:.4rem .85rem;border:1px solid #1d1d1f;border-radius:1.5rem;font:600 .9rem/1.35 system-ui,sans-serif;color:#fff;background:#1d1d1f;cursor:pointer;text-decoration:none}
.fw-assistant button[data-assistant-edit]{color:#005ba6;background:transparent;border-color:transparent;text-decoration:underline}
.fw-assistant h3{font:650 1.12rem/1.4 system-ui,sans-serif;margin:0}
.fw-assistant dl{margin:.4rem 0}.fw-assistant dt{font-weight:650}.fw-assistant dd{margin:0 0 .35rem}
.fw-assistant [data-assistant-result]{padding:.75rem 0 0}
.fw-assistant [hidden]{display:none!important}
.fw-assistant :is(summary,input,button,a,[tabindex]):focus-visible{outline:3px solid #005ba6;outline-offset:3px}
</style>`;

function renderPanel(route,options) {
  const lang=route.startsWith('/en/')?'en':'fr',t=copy[lang];
  const intro={...intros[route],...options.intro};
  const paths=Object.fromEntries(Object.entries(prices).map(([service,tiers])=>
    [service,Object.fromEntries(Object.keys(tiers).map(tier=>[tier,quotePath({service,tier})]))]));
  if(options.legacyQuoteFlow) {
    paths.site.business='/demarrer/?service=site&offre=visibilite';
    paths.site.premium=options.contactPath??'/contact/';
  }
  if(options.mobileFormAvailable===false) for(const tier of Object.keys(paths.application)) {
    paths.application[tier]='/demarrer/?service=application&offre='+tier;
  }
  const label=key=>'<span data-assistant-copy="'+key+'">'+escape(t[key])+'</span>';
  const question=([key,values])=>'<fieldset><legend>'+label(key)+'</legend>'+values.map(value=>
    '<label><input type="radio" name="'+key+'" value="'+value+'" required> '+label(value)+'</label>').join('')+'</fieldset>';
  return '<details class="fw-assistant" data-offer-assistant translate="no" lang="'+lang+'" data-intro="'+serialized(intro)+'" data-tiers="'+serialized(prices)+'" data-quote-paths="'+serialized(paths)+'">'+
    '<summary>'+label('title')+'</summary><div class="fw-assistant-body">'+
    '<p data-assistant-intro>'+escape(intro[lang])+'</p>'+
    '<form data-assistant-questions hidden novalidate>'+Object.entries(choices).map(question).join('')+
    '<p role="alert" data-assistant-error hidden>'+label('missing')+'</p>'+
    '<button type="submit" data-assistant-recommend>'+label('recommend')+'</button></form>'+
    '<div data-assistant-result hidden><h3 tabindex="-1" data-assistant-heading>'+label('result')+' · <span data-assistant-offer></span></h3>'+
    '<p data-assistant-scope></p><dl>'+[['service','typeLabel'],['audience','audienceLabel'],['scope','scopeLabel']].map(([key,name])=>'<dt>'+label(name)+'</dt><dd data-assistant-choice="'+key+'"></dd>').join('')+'</dl><p>'+label('note')+'</p>'+
    '<div class="fw-assistant-actions"><a class="fw-assistant-link" data-assistant-quote data-conversion-event="quote_click">'+label('quote')+'</a>'+
    '<button type="button" data-assistant-edit>'+label('edit')+'</button></div></div>'+
    '<noscript><p>'+escape(t.fallback)+' <a href="/demarrer/?service=site">'+escape(t.siteQuote)+'</a> · <a href="'+
      (options.mobileFormAvailable===false?'/demarrer/?service=application':'/demarrer/application/')+'">'+escape(t.appQuote)+'</a></p></noscript>'+
    '</div></details>';
}
function find(node,match,out=[]) {
  if(match(node)) out.push(node);
  for(const child of node.childNodes??[]) find(child,match,out);
  return out;
}
const attr=(node,key)=>node.attrs?.find(a=>a.name===key)?.value;
export function applyOfferAssistant(html,route,options={}) {
  if(!assistantRoutes.includes(route)) return html;
  const dom=parse(html,{sourceCodeLocationInfo:true});
  const one=(match,label,required=false)=>{
    const nodes=find(dom,match);
    assert.ok(nodes.length===(required?1:0)||(!required&&nodes.length===1),'Missing or ambiguous '+label+' on '+route);
    return nodes[0];
  };
  const canonical=one(n=>n.tagName==='link' && attr(n,'rel')==='canonical','canonical');
  if(canonical) assert.equal(attr(canonical,'href'),'https://flex-web.fr'+route);
  const comparison=one(n=>attr(n,'data-offer-price-comparison')!==undefined,'comparison',true);
  const head=one(n=>n.tagName==='head','head',true);
  const body=one(n=>n.tagName==='body','body',true);
  const edits=[];
  function replaceOrInsert(marker,at,content) {
    const node=one(n=>attr(n,marker)!==undefined,marker);
    const range=node?.sourceCodeLocation;
    edits.push([range?.startOffset??at,range?.endOffset??at,content]);
  }
  if(route==='/creation-site-internet/') {
    const essential = priceTiers.web.find(tier => tier.id === 'essentielle');
    const example = '<section data-website-budget-example aria-labelledby="budget-premier-site">' +
      '<h3 class="fw-price-heading" id="budget-premier-site">Quel site peut lancer un artisan avec ' + escape(essential.price.fr) + ' ?</h3>' +
      '<p class="fw-price-note">Par exemple, un artisan peintre peut consacrer les cinq pages de sa formule Essentielle à son activité, à ses prestations, à ses photos de chantiers, à sa zone d’intervention et au formulaire de contact. Un visiteur peut ainsi voir son travail puis demander un devis.</p>' +
      '<p class="fw-price-note">Pour chiffrer votre projet, indiquez les textes et les photos que vous avez déjà. Demandez à faire préciser le coût du nom de domaine et de l’hébergement. La maintenance est facultative. <a class="fw-choose" href="/creation-site-internet-pas-cher/">Voir ce que comprend un site à petit budget</a></p>' +
      '<p class="fw-price-note">Pour voir comment un artisan présente ses ouvrages et sa zone d’intervention, consultez <a class="fw-choose" href="/realisations/serrurier73/">la réalisation Serrurier 73</a>. Son tarif de création n’est pas publié.</p>' +
      '</section>';
    replaceOrInsert('data-website-budget-example', comparison.sourceCodeLocation.endTag.startOffset, example);
  }
  replaceOrInsert('data-offer-assistant',comparison.sourceCodeLocation.endOffset,renderPanel(route,options));
  replaceOrInsert('data-assistant-style',head.sourceCodeLocation.endTag.startOffset,style);
  replaceOrInsert('data-assistant-script',body.sourceCodeLocation.endTag.startOffset,
    '<script type="module" data-assistant-script src="'+ASSET_PATH+'"></script>');
  for(const [start,end,replacement] of edits.sort((a,b)=>b[0]-a[0])) html=html.slice(0,start)+replacement+html.slice(end);
  return html;
}
