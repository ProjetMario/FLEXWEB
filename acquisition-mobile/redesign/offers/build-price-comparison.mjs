// Preserve the offer comparison with the routes available in each version of the site.
import {mkdir,readFile,stat,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parse} from 'parse5';
import {applyOfferPricing,offerPriceRoutes} from './price-comparison.mjs';
import {applyOfferAssistant,ASSET_PATH,assetBytes} from '../../assistant-offre/ui.mjs';

async function hasPage(directory,route) {
  try { return (await stat(join(directory,route,'index.html'))).isFile(); }
  catch(error) { if(error.code==='ENOENT') return false; throw error; }
}

function useGeneralAppForm(html) {
  if(!html.includes('/demarrer/application')) return html;
  const replacements=[];
  function visit(node) {
    if(node.tagName==='a') {
      const href=node.attrs.find(a=>a.name==='href')?.value;
      if(href && /^\/demarrer\/application\/?(?:[?#]|$)/.test(href)) {
        const url=new URL(href,'https://flex-web.fr');
        url.searchParams.set('service','application');
        replacements.push({...node.sourceCodeLocation.attrs.href,value:'href="/demarrer/'+url.search.replaceAll('&','&amp;')+url.hash.replaceAll('"','%22')+'"'});
      }
    }
    for(const child of node.childNodes??[]) visit(child);
  }
  visit(parse(html,{sourceCodeLocationInfo:true}));
  for(const {startOffset,endOffset,value} of replacements.reverse()) html=html.slice(0,startOffset)+value+html.slice(endOffset);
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
    const result=applyOfferAssistant(mobileForm?comparison:useGeneralAppForm(comparison),route,options);
    if(source!==result) await writeFile(file,result);
  }
  const guideFile=join(directory,ASSET_PATH);
  await mkdir(dirname(guideFile),{recursive:true});
  await writeFile(guideFile,assetBytes);
}

if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  await buildPriceComparisons(process.argv[2] || 'dist');
}
