// Run once after all static pages and public contact overlays have been generated.
import {execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {cache} from '../scripts/baseline.mjs';
import {applyMobileQuoteEnglishDictionary,mobileQuoteDictionaryPath} from '../scripts/quote.mjs';
import {quotePanelDictionary, quotePanelRoutes} from './quote-panel-reading.mjs';
import {regionalMobileRoutes} from '../geo/regional-mobile-offers.mjs';
import {applyRegionalDictionary, regionalDictionaryPath} from '../geo/regional-mobile-reading.mjs';
const here=fileURLToPath(new URL('./',import.meta.url)),directory=join(cache,'language','build-python');
mkdirSync(directory,{recursive:true});
const run=(bin,args)=>execFileSync(bin,args,{stdio:'inherit',env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}});
if(!existsSync(join(directory,'bin/python')))run('python3',['-m','venv',directory]);
const python=join(directory,'bin/python');
run(python,['-m','pip','install','--disable-pip-version-check','-r',join(here,'requirements.txt')]);
const output=process.argv[2]||'dist';
run(python,[join(here,'build.py'),output]);
const mobileDictionary=join(output,mobileQuoteDictionaryPath);
if(existsSync(mobileDictionary)) writeFileSync(mobileDictionary,applyMobileQuoteEnglishDictionary(readFileSync(mobileDictionary,'utf8')));
for (const route of quotePanelRoutes) {
  if (!existsSync(join(output, route, 'index.html'))) continue;
  const [path, bytes] = await quotePanelDictionary(route, asset => readFileSync(join(output, asset)));
  writeFileSync(join(output, path), bytes);
}
for (const route of regionalMobileRoutes) {
  const file=join(output,regionalDictionaryPath(route));
  if(existsSync(file)) writeFileSync(file,applyRegionalDictionary(readFileSync(file,'utf8'),route));
}
run(process.execPath,[join(here,'inventory-check.mjs'),output]);
