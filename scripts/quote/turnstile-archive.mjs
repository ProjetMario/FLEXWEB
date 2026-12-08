// Build in memory. Publication must separately certify the paired automation function.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';

const routes = ['/demarrer/', '/demarrer/application/'];
const hash = data => createHash('sha256').update(data).digest('hex').slice(0,16);
function once(s, from, to) {
  assert.equal(s.split(from).length,2,'Unexpected or ambiguous source for quote protection');
  return s.replace(from,() => to);
}
export async function buildArchivedQuoteProtection(read, publicSitekey) {
  assert.match(publicSitekey,/^[a-zA-Z0-9_-]{20,100}$/);
  const files = new Map(), put=(p,v)=>{ assert.ok(!files.has(p)||files.get(p)===v); files.set(p,v); };
  const helper = await readFile(new URL('../../src/components/onboarding/quote-check.mjs',import.meta.url),'utf8');
  const helperName = 'QuoteCheck.'+hash(helper)+'.js';
  put('/_astro/'+helperName,helper);
  for (const route of routes) {
    const html = await read(route);
    const label = route === routes[0] ? 'StartProject' : 'StartApplication';
    const old = html.match(new RegExp('component-url="(/_astro/'+label+'\\.[\\w-]+\\.js)"'))?.[1];
    assert.ok(old,'Missing quote island');
    let source = await read(old);
    const origApi = source.match(/from"\.\/(api\.[\w-]+\.js)"/)?.[1]; assert.ok(origApi);
    let api = await read('/_astro/'+origApi);
    api = once(api,'async function i(e,a={},r){','async function i(e,a={},r,fwCheck){');
    api = once(api,'headers:{"Content-Type":"application/json",','headers:{"Content-Type":"application/json",...(fwCheck?{"X-Turnstile-Token":fwCheck}:{}),');
    const apiName = 'QuoteApi.'+hash(api)+'.js';
    put('/_astro/'+apiName,api);
    source = once(source,'from"./'+origApi+'"','from"./'+apiName+'"');
    source = once(source,'P=a.useRef(null),','fwToken=a.useRef(""),[fwVersion,fwRefresh]=a.useState(0),P=a.useRef(null),');
    source = once(source,'await _("intake",','await ((action,data)=>{if(!fwToken.current)throw new Error("La vérification anti-robot n’est pas terminée. Patientez un instant puis réessayez.");const value=fwToken.current;fwToken.current="";return _(action,data,undefined,value).finally(()=>fwRefresh(n=>n+1))})("intake",');
    source = once(source,'e.jsx("button",{className:"flow-button",disabled:p,type:"submit",','e.jsx(FwCheck,{token:fwToken},fwVersion),e.jsx("button",{className:"flow-button",disabled:p,type:"submit",');
    source += '\nimport {createQuoteCheck as fwFactory} from "./'+helperName+'";\nconst FwCheck=fwFactory(a,'+JSON.stringify(publicSitekey)+');\n';
    const asset = '/_astro/'+label+'.'+hash(source)+'.js'; put(asset,source);
    let result=once(html,'component-url="'+old+'"','component-url="'+asset+'"');
    result=once(result,'<button class="flow-button" type="submit">','<div></div><button class="flow-button" type="submit">');
    put(route,result);
  }
  return files;
}
