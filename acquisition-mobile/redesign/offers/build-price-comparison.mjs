// Preserve the offer comparison with the routes available in each version of the site.
import {mkdir,readFile,stat,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parse} from 'parse5';
import {regionalMobileRoutes} from '../../geo/regional-mobile-offers.mjs';
import {applyOfferPricing,offerPriceRoutes} from './price-comparison.mjs';
import {applyOfferAssistant,ASSET_PATH,assetBytes} from '../../assistant-offre/ui.mjs';

async function hasPage(directory,route) {
  try { return (await stat(join(directory,route,'index.html'))).isFile(); }
  catch(error) { if(error.code==='ENOENT') return false; throw error; }
}

const origin = 'https://flex-web.fr';
const frenchStore = 'https://apps.apple.com/fr/app/footnation-football-clubs/id6803557829';
const attr = (node,key) => node.attrs?.find(a=>a.name===key)?.value;
const escapeAttribute = value => value.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');

// Keep query parameters and fragments when a build provides only the general form.
function generalAppForm(href) {
  const url = new URL(href,origin);
  url.pathname = '/demarrer/';
  url.searchParams.set('service','application');
  return url.pathname + url.search + url.hash;
}

function adaptBuildDestinations(html, {mobileForm,frProof = true,regionalRoute}) {
  if (mobileForm && frProof) return html;
  const replacements = [];
  function replaceAttribute(node,key,value) {
    replacements.push({...node.sourceCodeLocation.attrs[key],value:key+'="'+escapeAttribute(value)+'"'});
  }
  function visit(node) {
    if (node.tagName === 'a') {
      const href = attr(node,'href');
      if (!mobileForm && href && /^\/demarrer\/application\/?(?:[?#]|$)/.test(href)) {
        replaceAttribute(node,'href',generalAppForm(href));
      } else if (regionalRoute && !frProof && href === '/realisations/footnation/') {
        replaceAttribute(node,'href',frenchStore);
      }
    }
    if (regionalRoute && !mobileForm && node.tagName === 'astro-island' && /\/Navigation\./.test(attr(node,'component-url') || '')) {
      const props = JSON.parse(attr(node,'props') || '{}');
      if (props.quoteHref?.[1] === '/demarrer/application/') {
        props.quoteHref[1] = generalAppForm(props.quoteHref[1]);
        replaceAttribute(node,'props',JSON.stringify(props));
      }
    }
    if (regionalRoute && !mobileForm && node.tagName === 'script' && attr(node,'type') === 'application/ld+json') {
      const graph = JSON.parse(node.childNodes.map(n=>n.value).join(''));
      const service = graph['@graph']?.find(n=>n['@type']==='Service' && n.url===origin+regionalRoute);
      let changed = false;
      for (const offer of Array.isArray(service?.offers) ? service.offers : []) {
        if (typeof offer.url === 'string' && offer.url.startsWith(origin+'/demarrer/application/')) {
          offer.url = origin + generalAppForm(offer.url);
          changed = true;
        }
      }
      if (changed) replacements.push({
        startOffset:node.sourceCodeLocation.startTag.endOffset, endOffset:node.sourceCodeLocation.endTag.startOffset,
        value:JSON.stringify(graph).replaceAll('<','\\u003c'),
      });
    }
    for (const child of node.childNodes ?? []) visit(child);
  }
  visit(parse(html,{sourceCodeLocationInfo:true}));
  // Source ranges for props, HTML links and JSON-LD cannot overlap.
  for (const {startOffset,endOffset,value} of replacements.reverse()) html=html.slice(0,startOffset)+value+html.slice(endOffset);
  return html;
}

export async function buildPriceComparisons(directory) {
  const quoteForm=await readFile(join(directory,'demarrer/index.html'),'utf8');
  const legacyQuoteFlow=/<option\b[^>]*\bvalue=["']visibilite["']/.test(quoteForm);
  const [frProof,enProof,mobileForm,frContact,enContact]=await Promise.all(
    ['/realisations/footnation/','/en/case-studies/footnation/','/demarrer/application/','/contact/','/en/contact/'].map(route=>hasPage(directory,route))
  );
  if(legacyQuoteFlow && !frContact) throw new Error('French contact form missing for custom Premium quotes');
  for(const route of offerPriceRoutes) {
    const file=join(directory,route,'index.html');
    const source=await readFile(file,'utf8');
    const en=route.startsWith('/en/');
    const options={
      legacyQuoteFlow,caseStudyAvailable:en?enProof:frProof,contactPath:en&&enContact?'/en/contact/':'/contact/',
      mobileFormAvailable:mobileForm,
    };
    const comparison=applyOfferPricing(source,route,options);
    const result=applyOfferAssistant(mobileForm?comparison:adaptBuildDestinations(comparison,{mobileForm}),route,options);
    if(source!==result) await writeFile(file,result);
  }
  if (!mobileForm || !frProof) {
    for (const regionalRoute of regionalMobileRoutes) {
      if (!await hasPage(directory,regionalRoute)) continue;
      const file = join(directory,regionalRoute,'index.html');
      const source = await readFile(file,'utf8');
      const output = adaptBuildDestinations(source,{mobileForm,frProof,regionalRoute});
      if (output !== source) await writeFile(file,output);
    }
  }
  const guideFile=join(directory,ASSET_PATH);
  await mkdir(dirname(guideFile),{recursive:true});
  await writeFile(guideFile,assetBytes);
}

if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  await buildPriceComparisons(process.argv[2] || 'dist');
}
