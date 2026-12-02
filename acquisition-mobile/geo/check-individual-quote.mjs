import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {formOrigin, previewFormOrigin} from '../language/markup.mjs';
import {individualQuoteCopy, individualQuoteHref} from './individual-quote-copy.mjs';

const production = 'https://flex-web.fr';
const [origin, mode] = process.argv.slice(2);
assert.match(origin ?? '', /^https:\/\/(?:flex-web\.fr|[0-9a-f]{24}--flex-webb\.netlify\.app)$/);
assert.ok(mode === undefined || (mode === '--candidate' && origin === production));
const candidate = mode === '--candidate';
const receiver = origin === production ? formOrigin : previewFormOrigin;
const french = '/projets-sites/particuliers/saint-marcellin-fr-38416/';
const swissDE = '/projets-sites/particuliers/bern-ch-351/';
const swissFR = '/projets-sites/suisse/fr/particuliers/bern-ch-351/';
const swissIT = '/projets-sites/suisse/it/particuliers/bern-ch-351/';
const dictionary = '/language-assets/data/fr-en/locations-particuliers.json';
const storageKey = 'flex-web-cookie-consent';
const sample = [
  {path:french, lang:'fr', width:390, consent:'refused'},
  {path:french, lang:'fr', width:1440, noJS:true, secondary:true},
  {path:french, lang:'en', width:390, consent:'accepted', secondary:true},
  {path:swissFR, lang:'fr', width:1440, consent:'revoked', from:swissDE},
  {path:swissDE, lang:'de', width:390, noJS:true, from:swissFR},
  {path:swissIT, lang:'it', width:1440, consent:'refused', from:swissDE, secondary:true},
];
const labels = {
  accept:/^(?:J.accepte|Accept|Akzeptieren|Accetta)$/i,
  refuse:/^(?:Je refuse|Decline|Ablehnen|Rifiuta)$/i,
  settings:/^(?:Choix des cookies|Cookie settings|Choice of cookies|Cookie-Einstellungen|Impostazioni cookie)$/i,
};
const text = s => s.replace(/\s+/gu,' ').trim();
const candidatePages = new Map();

async function transformed(path) {
  if (!candidatePages.has(path)) {
    const {applyIndividualQuote} = await import('./individual-quote.mjs');
    const res = await fetch(origin+path, {redirect:'error',headers:{'user-agent':'FlexWeb-Quote-Journey-Audit/1.0'}});
    assert.equal(res.status,200,path);
    candidatePages.set(path,applyIndividualQuote(path,await res.text()));
  }
  return candidatePages.get(path);
}

async function consentChoice(page, state) {
  const button = name => page.getByRole('button',{name:labels[name],exact:true});
  const first = state === 'refused' ? 'refuse' : 'accept';
  await button(first).click();
  if (state === 'revoked') {
    await page.waitForFunction(key => localStorage.getItem(key) === 'accepted', storageKey);
    await button('accept').waitFor({state:'hidden'});
    const settings = button('settings');
    await settings.scrollIntoViewIfNeeded();
    // The footer is an Astro client:visible island. Its server-rendered button
    // receives its click handler when the island has finished hydrating.
    await page.waitForFunction(() => !document.querySelector('footer')?.closest('astro-island[ssr]'));
    await settings.click();
    await button('refuse').click();
  }
  const value = state === 'accepted' ? 'accepted' : 'refused';
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),storageKey), value);
}

async function check(browser, scenario) {
  const {path,lang,width,consent,noJS,secondary,from} = scenario;
  const context = await browser.newContext({
    viewport:{width,height:900}, javaScriptEnabled:!noJS, serviceWorkers:'block',
    userAgent:'FlexWeb-Quote-Journey-Audit/1.0', locale:'fr-FR',
  });
  const clickRecords = [];
  let writes = 0;
  try {
    await context.routeWebSocket('**/*', ws=>ws.close());
    await context.route('**/*', async route=>{
      const req=route.request(), url=new URL(req.url());
      if (!['GET','HEAD'].includes(req.method())) {writes++;return route.abort();}
      if (![origin,receiver].includes(url.origin) || /^\/(?:api|admin|\.netlify|private)(?:\/|$)/.test(url.pathname))
        return route.abort();
      if (candidate && url.origin===origin) {
        if (url.pathname===dictionary) return route.fulfill({contentType:'application/json',body:await readFile(new URL('../../public'+dictionary,import.meta.url))});
        if (url.pathname===path || url.pathname===from) return route.fulfill({contentType:'text/html; charset=utf-8',body:await transformed(url.pathname)});
      }
      return route.continue();
    });

    const page=await context.newPage();page.setDefaultTimeout(12000);
    const start=await page.goto(origin+(from||path),{waitUntil:'domcontentloaded'});
    assert.equal(start.status(),200);
    if(from){
      const alternate=page.locator('article a[href="'+path+'"]').first();
      assert.ok(await alternate.isVisible(), 'Swiss language link '+path);
      await alternate.click();
      await page.waitForURL(origin+path);
    }
    if (lang==='en') {
      await page.locator('[data-fw-language="en"]:visible').first().click();
    }
    await page.locator('html[lang|="'+lang+'"]').waitFor({state:'attached'});
    assert.equal(new URL(page.url()).pathname,path);
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),production+path);

    const article=page.locator('article');
    const actions=article.locator('a.action');
    assert.equal(await actions.count(),2,path);
    const copy=individualQuoteCopy[lang];
    for(const [index,name] of [[0,'primary'],[1,'secondary']]){
      const link=actions.nth(index);
      assert.equal(await link.getAttribute('href'),individualQuoteHref,path+' must lead to the website quotation form');
      assert.equal(text(await link.textContent()).replace(/\s*→$/u,''),text(copy[name]),lang);
      assert.equal(await link.getAttribute('data-conversion-event'),'quote_click');
      assert.equal(await link.getAttribute('data-conversion-service'),'site');
    }
    assert.ok(text(await article.innerText()).includes(text(copy.instructions)),path+' instructions');
    if(!noJS){
      await consentChoice(page,consent);
      await page.exposeFunction('recordQuoteClick',record=>clickRecords.push(record));
      await page.evaluate(()=>{
        window.addEventListener('click',e=>{
          if (!e.target.closest('article a.action'))return;
          const tracked=Array.from(window.dataLayer||[]).filter(x=>x[0]==='event'&&['quote_click','generate_lead','contact_form_click'].includes(x[1]));
          void window.recordQuoteClick(tracked.map(x=>[x[1],x[2]?.service_type]));
        },{once:true});
      });
    }
    const target=origin+individualQuoteHref;
    const cta=actions.nth(secondary?1:0);
    await cta.scrollIntoViewIfNeeded();
    const box=await cta.boundingBox();
    assert.ok(box && box.x>=-1 && box.x+box.width<=width+1 && box.height>0,'CTA clipped');
    const [nav]=await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),cta.click()]);
    assert.equal(nav.status(),200);assert.equal(page.url(),target);
    const form=page.locator('form.flow-card');
    const profile=form.locator('select[name=clientType]');
    const plan=form.locator('select[name=planId]');
    assert.equal(await form.count(),1);
    assert.match(await page.locator('h1').innerText(),/site internet|website/i);
    assert.deepEqual(await profile.locator('option').evaluateAll(options=>options.map(o=>o.value)),['pro','particulier']);
    assert.equal(await plan.inputValue(),'essentielle');
    const plans = await plan.locator('option').allTextContents();
    for (const price of ['299', '590', '990']) assert.ok(plans.some(option => option.includes(price)), 'Site price '+price);
    const individual = profile.locator('option[value=particulier]');
    if (lang==='en') await page.waitForFunction(() => document.querySelector('select[name=clientType] option[value=particulier]')?.textContent.trim()==='An individual');
    const profileLabel = text(await individual.textContent());
    assert.match(profileLabel,/^(?:Un particulier|Particulier|An individual)$/i);
    const formLanguage = await page.locator('html').getAttribute('lang');
    if(noJS){
      assert.ok(await profile.isDisabled());
      const phone=page.locator('a[href="tel:+33757830262"]:visible').first();
      if(origin===production) {
        assert.ok(await phone.isVisible(),'Direct phone on the live quote form without JavaScript');
      } else if(!await phone.isVisible()) {
        // The preview has its own form resources. Follow its real contact link.
        await page.locator('a[href="/contact/"]:visible').first().click();
        await page.waitForURL(origin+'/contact/');
        assert.ok(await phone.isVisible(),'Phone on the preview contact page');
        assert.ok(await page.locator('#contact-form a[href="'+receiver+'/"]').isVisible(),'Standalone form on the preview');
        await page.goBack({waitUntil:'domcontentloaded'});
        await page.waitForURL(target);
      }
    }else{
      await form.locator('select[name=clientType]:enabled').waitFor();
      await profile.selectOption('particulier');
      assert.equal(await profile.inputValue(),'particulier');
      for(const field of ['contactName','email','phone','message'])
        assert.ok(await form.locator('[name="'+field+'"]').isEnabled(),field);
      assert.equal(await form.locator('[name="company"][required],[name="siret"][required]').count(),0);
      if(path===swissIT) {
        await form.locator('[name=contactName]').fill('Essai local');
        await form.locator('[name=email]').fill('essai@example.invalid');
        await form.locator('[name=phone]').fill('+41 44 555 01 23');
        await form.locator('[name=message]').fill('Projet de site personnel à Berne, 3000. Essai local.');
        assert.ok(await form.evaluate(el=>el.checkValidity()),'Swiss contact details rejected by browser validation');
      }
      assert.deepEqual(clickRecords,[consent==='accepted'?[['quote_click','site']]:[]]);
      assert.equal(await page.evaluate(k=>localStorage.getItem(k),storageKey),consent==='accepted'?'accepted':'refused');
      if(consent!=='accepted') assert.equal(await page.evaluate(()=>sessionStorage.getItem('flexweb-acquisition-v1')),null);
    }
    await page.goBack({waitUntil:'domcontentloaded'});
    await page.waitForURL(origin+path);
    await page.locator('html[lang|="'+lang+'"]').waitFor({state:'attached'});
    assert.equal(await page.locator('article a.action').first().getAttribute('href'),individualQuoteHref);
    assert.equal(writes,0,'Unexpected outgoing write was blocked');
    console.log(path,lang,width,noJS?'sans JavaScript':consent,secondary?'secondaire':'principal','formulaire '+formLanguage+' ('+profileLabel+')','OK');
  } finally {await context.close();}
}

const browser=await chromium.launch();
try { for(const scenario of sample) await check(browser,scenario); }
finally {await browser.close();}
