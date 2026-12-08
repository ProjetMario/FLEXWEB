// Production HTML and bundles are read only. Every browser request is intercepted.
// No POST leaves Chromium. The provider and the recipient response are simulated.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {buildArchivedQuoteProtection} from './turnstile-archive.mjs';

const origin='https://flex-web.fr', read=async p=>{
  assert.ok(p.startsWith('/') && !p.startsWith('//') && !p.startsWith('/api/'));
  const r=await fetch(origin+p,{redirect:'error'});assert.equal(r.status,200);return r.text();
};
// Before promotion exercise the proposed archive. Afterwards exercise the
// actual deployed modules; the provider and all intake calls remain simulated.
const patched = await Promise.all([['/demarrer/','StartProject'],['/demarrer/application/','StartApplication']].map(async ([route,name])=>{
  const html=await read(route);
  const component=html.match(new RegExp('component-url="(/_astro/'+name+'\\.[a-zA-Z0-9_-]+\\.js)"'))?.[1];
  assert.ok(component,'Missing published quote component for '+route);
  return /from\s*"\.\/QuoteCheck\.[a-f0-9]{16}\.js"/.test(await read(component));
}));
assert.equal(patched[0],patched[1],'Partial Turnstile deployment');
const files=patched[0]?new Map():await buildArchivedQuoteProtection(read,'LOCAL_SIMULATION_ONLY_NO_REAL_KEY');
const browser=await chromium.launch(process.env.CHROME_BIN ? {executablePath:process.env.CHROME_BIN} : {});
try {
  for (const [path,service] of [['/demarrer/','site'],['/demarrer/application/','application']]) {
    const ctx=await browser.newContext({serviceWorkers:'block'}), attempts=[];
    await ctx.addInitScript(()=>{
      let options;window.turnstile={
        render(el,o){ options=o; el.dataset.simulated='true'; return 'local'; },
        remove(){options=null;},
      };
      window.simulatedQuoteCheck=t=>options.callback(t);
      localStorage.setItem('flex-web-cookie-consent','refused');
    });
    try {
      await ctx.route('**/*',async r=>{
        const req=r.request(), u=new URL(req.url());
        if (u.origin!==origin) return r.abort();
        if (req.method()==='POST' && u.pathname==='/api/automation/intake') {
          attempts.push({body:req.postDataJSON(),headers:await req.allHeaders()});
          return r.fulfill({status:422,json:{error:'Simulation, aucun envoi.'}});
        }
        if (req.method()!=='GET'||u.pathname.startsWith('/api/')) return r.abort();
        if (files.has(u.pathname))return r.fulfill({contentType:u.pathname.endsWith('.js')?'application/javascript':'text/html; charset=utf-8',body:files.get(u.pathname)});
        return r.continue();
      });
      const page=await ctx.newPage(), errors=[];
      page.on('pageerror', e=>errors.push(e.message));
      await page.goto(origin+path+'?offre=business',{waitUntil:'domcontentloaded'});
      const form=page.locator('form.flow-card');
      await form.locator('[data-simulated=true]').waitFor({state:'attached'});
      await form.locator('[name=contactName]').fill('Simulation locale');
      await form.locator('[name=email]').fill('simulation@example.invalid');
      await form.locator('[name=phone]').fill('0100000000');
      await form.locator('[name=message]').fill('Vérification locale du parcours de demande de devis.');
      const submit=form.locator('button[type=submit]');
      await submit.click();
      await page.getByText('La vérification anti-robot n’est pas terminée.',{exact:false}).waitFor();
      assert.equal(attempts.length,0);
      for(const token of ['local-A','local-B']){
        await page.evaluate(t=>window.simulatedQuoteCheck(t),token);
        const done=page.waitForResponse(r=>r.url().endsWith('/api/automation/intake'));
        await submit.click();await done;
        await page.getByText('Simulation, aucun envoi.',{exact:true}).waitFor();
        await form.locator('[data-simulated=true]').waitFor({state:'attached'});
        assert.equal(attempts.at(-1).headers['x-turnstile-token'],token);
        assert.equal(attempts.at(-1).body.publicQuote.service,service);
        assert.ok(!JSON.stringify(attempts.at(-1).body).includes(token));
      }
      assert.equal(attempts.length,2);
      assert.equal(attempts[0].body.requestKey,attempts[1].body.requestKey);
      assert.deepEqual(errors,[]);
      console.log(path,'OK — aucun POST sans contrôle, deux tentatives simulées avec des jetons distincts et la même demande.');
    } finally {await ctx.close();}
  }
} finally {await browser.close();}
