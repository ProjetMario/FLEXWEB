import * as quotePanels from '../../scripts/quote-panels-release.mjs';
import * as quoteDiscovery from '../../geo/quote-discovery-release.mjs';
import * as countryMenus from '../../language/country-menus-release.mjs';
import {receiptFile as androidProofReceipt, applyAndroidProofDelta, checkAndroidProofPages, titlePrefix as androidProofTitle} from '../../geo/android-proof-release.mjs';
import {receiptFile as metricsReceipt, applyMetricsDelta, checkMetricsPages, titlePrefix as metricsTitle} from '../../geo/regional-mobile-metrics-release.mjs';
import {receiptFile as savoieReceipt, applySavoieDelta, checkSavoiePages, titlePrefix as savoieTitle} from '../../geo/savoie-guides-release.mjs';
import {receiptFile as regionalMobileReceipt, applyRegionalMobileDelta, checkRegionalMobilePages, titlePrefix as regionalMobileTitle} from '../../geo/regional-mobile-release.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {filesOf,rawFile,netJSON,request} from '../../catalogue/netlify.mjs';
import {digestOf,functionPayload} from '../../scripts/deploys.mjs';
import {applyPatch,checkReceiver,deployDelta,project,readSite,edgeFolder,sha256} from './delta.mjs';
import {applyLanguageDelta,titlePrefix as languageTitle} from '../../language/release.mjs';
import {applyGeoDelta,titlePrefix as geoTitle} from '../../geo/release.mjs';
import {checkGeoPages} from '../../geo/check.mjs';
import {applyQuoteGrowthDelta,receiptFile as growthReceipt,titlePrefix as growthTitle} from '../../geo/quote-growth-release.mjs';
import {checkQuoteGrowthPages} from '../../geo/check-quote-growth.mjs';
import {applyMobileTierDelta,receiptFile as mobileTierReceipt,titlePrefix as mobileTierTitle} from '../../geo/mobile-tier-release.mjs';
import {checkMobileTierPages} from '../../geo/check-mobile-tier.mjs';
import {applyAssistantDelta,verifyEditorialSitemaps,checkAssistantNavigationCookies,receiptFile as assistantReceipt,titlePrefix as assistantTitle} from '../../assistant-offre/release.mjs';
import {checkAssistantPages,protectedResponses} from '../../assistant-offre/check.mjs';
import {checkReadingPages,checkFormBridge} from '../../language/http-check.mjs';
import {applyOfferAlternatesDelta, checkOfferAlternatesPages, receiptFile as alternatesReceipt, titlePrefix as alternatesTitle} from '../../geo/offer-alternates-release.mjs';
import {applyEnglishLocalEnquiriesDelta, checkEnglishLocalEnquiriesPages, receiptFile as localEnquiriesReceipt, titlePrefix as localEnquiriesTitle} from '../../geo/english-local-enquiries-release.mjs';
import {applyContactDraftDelta,checkContactDraftAsset,receiptFile as draftReceipt,titlePrefix as draftTitle} from '../../language/contact-draft-release.mjs';
import {checkPages as checkContactPages,checkSitemap} from './check-delta.mjs';

assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.GITHUB_EVENT_NAME,'workflow_dispatch');
assert.equal(process.env.GITHUB_REF,'refs/heads/main');
assert.equal(process.env.GITHUB_REPOSITORY?.toLowerCase(),'projetmario/flexweb');
const scopes=new Map([
  [undefined, {file:new URL('./delta-receipt.json',import.meta.url), applyDelta:applyPatch, checkPages:checkContactPages}],
  ['--language', {file:new URL('../../language/preview.json',import.meta.url), applyDelta:applyLanguageDelta, checkPages:checkReadingPages, titlePrefix:languageTitle}],
  ['--geo-pricing', {file:new URL('../../geo/preview.json',import.meta.url), applyDelta:applyGeoDelta, checkPages:checkGeoPages, titlePrefix:geoTitle}],
  ['--quote-growth', {file:growthReceipt, applyDelta:applyQuoteGrowthDelta, checkPages:checkQuoteGrowthPages, titlePrefix:growthTitle}],
  ['--contact-draft', {file:draftReceipt, applyDelta:applyContactDraftDelta, checkPages:checkContactDraftAsset, titlePrefix:draftTitle}],
  ['--assistant-offre', {file:assistantReceipt, applyDelta:applyAssistantDelta, checkPages:checkAssistantPages, titlePrefix:assistantTitle}],
  ['--offer-alternates', {file:alternatesReceipt, applyDelta:applyOfferAlternatesDelta, checkPages:checkOfferAlternatesPages, titlePrefix:alternatesTitle}],
  ['--english-local-enquiries', {file:localEnquiriesReceipt, applyDelta:applyEnglishLocalEnquiriesDelta, checkPages:checkEnglishLocalEnquiriesPages, titlePrefix:localEnquiriesTitle}],
  ['--savoie-guides', {file:savoieReceipt, applyDelta:applySavoieDelta, checkPages:checkSavoiePages, titlePrefix:savoieTitle}],
  ['--quote-offers', {file:quotePanels.receiptFile, applyDelta:quotePanels.applyDelta, checkPages:quotePanels.checkPages, titlePrefix:quotePanels.titlePrefix}],
  ['--quote-discovery', {file:quoteDiscovery.receiptFile, applyDelta:quoteDiscovery.applyDelta, checkPages:quoteDiscovery.checkPages, titlePrefix:quoteDiscovery.titlePrefix}],
  ['--country-menus', {file:countryMenus.receiptFile, applyDelta:countryMenus.applyDelta, checkPages:countryMenus.checkPages, titlePrefix:countryMenus.titlePrefix}],
  ['--android-proof', {file:androidProofReceipt, applyDelta:applyAndroidProofDelta, checkPages:checkAndroidProofPages, titlePrefix:androidProofTitle}],
  ['--regional-mobile-metrics', {file:metricsReceipt, applyDelta:applyMetricsDelta, checkPages:checkMetricsPages, titlePrefix:metricsTitle}],
  ['--regional-mobile', {file:regionalMobileReceipt, applyDelta:applyRegionalMobileDelta, checkPages:checkRegionalMobilePages, titlePrefix:regionalMobileTitle}],
  ['--mobile-tier', {file:mobileTierReceipt, applyDelta:applyMobileTierDelta, checkPages:checkMobileTierPages, titlePrefix:mobileTierTitle}],
]);
const scope=process.argv[3];
assert.ok(scopes.has(scope),'Unrecognized publication scope');
const {file,applyDelta,checkPages,titlePrefix}=scopes.get(scope);
const deltaOptions=titlePrefix?{baseHasEdge:true,titlePrefix}:{};
if(scope==='--language')await checkFormBridge();
const receipt=JSON.parse(await readFile(file,'utf8'));
assert.equal(process.argv[2],receipt.preview);
const checkHead=()=>assert.equal(execFileSync('gh',['api','repos/ProjetMario/FLEXWEB/commits/main','--jq','.sha'],{encoding:'utf8'}).trim(),process.env.GITHUB_SHA);
checkHead();
const base=await netJSON('/deploys/'+receipt.base);
const draft=await netJSON('/deploys/'+receipt.preview);
const before=await readSite(), live=before.published_deploy;
assert.equal(draft.site_id,base.site_id);
assert.equal(draft.context,'deploy-preview');
assert.equal(draft.state,'ready');
assert.ok(draft.edge_functions_present && live.locked);
assert.deepEqual(functionPayload(draft),functionPayload(base));
assert.equal(sha256(await rawFile(draft.id,edgeFolder+receipt.edge+'.eszip')),receipt.edge);
const source=await filesOf(base.id);
const files=applyDelta(source,receipt);
const actualDraft=await filesOf(draft.id);
assert.equal(digestOf(actualDraft),receipt.after);
if (scope === '--assistant-offre') {
  await verifyEditorialSitemaps({receipt,readBase:path=>rawFile(base.id,path),readPreview:path=>rawFile(draft.id,path)});
}
const url=id=>'https://'+id+'--flex-webb.netlify.app';
await checkPages(url(draft.id),files,receipt);
await checkReceiver();
checkHead();
const old=live.id===base.id;
const verifyProtected = ['--quote-offers', '--assistant-offre', '--offer-alternates', '--english-local-enquiries', '--savoie-guides', '--regional-mobile', '--regional-mobile-metrics', '--android-proof', '--country-menus', '--quote-discovery'].includes(scope);
const protectedRoutes = scope === '--quote-offers' ? ['/', '/en/', '/contact/', '/en/contact/'] : undefined;
const protectedBefore = verifyProtected && old ? await protectedResponses('https://flex-web.fr', protectedRoutes) : null;
let candidate;
const update=async path=>{const r=await request(path,{method:'POST'});await r.arrayBuffer();};
try {
  if(old) {
    assert.equal((await readSite()).published_deploy.id,base.id);
    // Preserve the live lock while Netlify prepares the new production-context copy.
    const copy={base,receipt,files,draft:false,...deltaOptions,getBytes:path=>rawFile(draft.id,path)};
    try {
      candidate=await deployDelta(copy);
    } catch (error) {
      if(!/HTTP (?:403|409|422).*?(?:locked|auto.?publish)/i.test(error.message))throw error;
      assert.equal((await readSite()).published_deploy.id,base.id);
      await update('/deploys/'+base.id+'/unlock');
      assert.equal((await readSite()).published_deploy.id,base.id);
      candidate=await deployDelta({...copy,locked:false});
    }
  } else {
    assert.equal(live.title,(deltaOptions.titlePrefix||'Formulaires publics — correctif différentiel ')+receipt.after,'Une autre publication est active');
    candidate=await netJSON('/deploys/'+live.id);
  }
  assert.equal(candidate.context,'production');
  assert.equal(candidate.state,'ready');
  assert.deepEqual(functionPayload(candidate),functionPayload(base));
  assert.equal(digestOf(await filesOf(candidate.id)),receipt.after,'Copie de production différente du correctif certifié');
  const active=(await readSite()).published_deploy;
  assert.ok([base.id,candidate.id].includes(active.id),'Publication concurrente');
  if(active.id!==candidate.id) {
    checkHead();
    // Explicitly publish only the production copy just verified, never the latest branch build.
    try {
      await update(project+'/deploys/'+candidate.id+'/restore');
    } catch (error) {
      if(!active.locked || !/HTTP (?:403|409|422).*?(?:locked|auto.?publish)/i.test(error.message))throw error;
      assert.equal((await readSite()).published_deploy.id,base.id);
      await update('/deploys/'+base.id+'/unlock');
      const now=(await readSite()).published_deploy.id;
      assert.ok([base.id,candidate.id].includes(now));
      if(now===base.id)await update(project+'/deploys/'+candidate.id+'/restore');
    }
  }
  for(let i=0;i<60;i++){
    if((await readSite()).published_deploy.id===candidate.id)break;
    await sleep(1000);
  }
  assert.equal((await readSite()).published_deploy.id,candidate.id);
  if(!(await readSite()).published_deploy.locked)await update('/deploys/'+candidate.id+'/lock');
  await checkPages('https://flex-web.fr',files,receipt);
  if (scope === '--assistant-offre') await checkAssistantNavigationCookies('https://flex-web.fr');
  if (protectedBefore) assert.deepEqual(await protectedResponses('https://flex-web.fr', protectedRoutes),protectedBefore,'Les pages protégées ont changé en production');
  await checkSitemap('https://flex-web.fr');
  await checkReceiver();
  console.log('Version publique vérifiée',candidate.id,'avec',Object.keys(receipt.changes).length,'fichiers ou règles modifiés.');
} finally {
  const active=(await readSite()).published_deploy;
  if([base.id,candidate?.id].includes(active.id)&&!active.locked)await update('/deploys/'+active.id+'/lock');
}
