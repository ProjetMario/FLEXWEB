// Run against the verified CRM function archive, with browser submissions, database writes,
// notifications and network traffic after intake confined to this local test.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {runInNewContext} from 'node:vm';
import {chromium} from 'playwright';
import offerIntakeBrief from '../../netlify/edge-functions/offer-intake-brief.js';

const archive = resolve(process.argv[2]);
const origin = new URL(process.argv[3] || 'https://flex-web.fr').origin;
const digest = createHash('sha256').update(await readFile(archive)).digest('hex');
assert.equal(digest,'d8f062e0e4479161996865ba7ab63e88d04ba99ccbf789e02925ac52dc57aced','Unexpected receiver revision');
const dir = await mkdtemp(join(tmpdir(),'offer-receiver-'));
const code = execFileSync('unzip',['-p',archive,'netlify/functions/automation.cjs'],{encoding:'utf8'});
const projects = new Map(), events = [], mail = [], prospects = [];
const db = {
  salesProject:{
    findUnique: async ({where}) => projects.get(where.requestKey),
    create: async ({data}) => {
      const project={...data,id:'local-'+projects.size};
      projects.set(data.requestKey,project);
      return project;
    },
  },
  prospect:{upsert:async ({create})=>{prospects.push(create);return {id:'local-prospect'};}},
  followUp:{create:async()=>{}},prospectInteraction:{create:async()=>{}},
  automationEvent:{create:async ({data}) => events.push(data)},
  automationMessage:{create:async ({data}) => mail.push(data)},
  $transaction:async fn=>fn(db),
};
try {
  execFileSync('unzip',['-q',archive,'node_modules/zod/*','-d',dir]);
  const localRequire=createRequire(join(dir,'test.cjs'));
  // Evaluate the exact archived validation, pricing, identity and createIntake
  // implementation. Inject only the persistence adapter and a local email queue.
  const start=code.indexOf('var import_node_crypto = require("node:crypto");');
  const end=code.indexOf('async function submitBrief(project, input) {');
  assert.ok(start>0 && end>start);
  const intake = runInNewContext(code.slice(start,end)+'\ncreateIntake;',{
    prisma:db,Buffer,process:{env:{}},require(name){
      if(name==='@prisma/client') return {Prisma:{PrismaClientKnownRequestError:class extends Error {}}};
      assert.ok(['zod','node:crypto'].includes(name),name);
      return localRequire(name);
    },
  });
  const browser=await chromium.launch();
  try {
    for(const [service,tier,clientType,scenario,lang] of [
      ['site','essentielle','pro','guided','fr'],['site','premium','particulier','guided','en'],
      ['application','essentielle','pro','guided','en'],['application','business','particulier','guided','fr'],['application','premium','pro','guided','fr'],
      ['site','business','pro','guided','en'],['site','business','particulier','direct','fr'],
      ['application','premium','particulier','abandoned','en'],['site','business','pro','abandoned','fr'],
      ['application','business','pro','overlap','fr'],['site','essentielle','particulier','overlap','en'],
    ]) {
      const ctx=await browser.newContext({serviceWorkers:'block'});
      const guideId=randomBytes(16).toString('hex');
      const wasGuided=scenario!=='direct', includesBrief=scenario==='guided';
      try {
        await ctx.addCookies([{name:'fw_reading_language',value:lang,url:origin}]);
        await ctx.addInitScript(({service,clientType,wasGuided,guideId})=>{
          if(!wasGuided || sessionStorage.getItem('flexweb-intake-v2'))return;
          const hex = Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
          sessionStorage.setItem('flexweb-intake-v2',JSON.stringify({
            requestKey:crypto.randomUUID(),accessToken:hex,
            assistantBrief:{version:1,service,scope:'integrate',audience:clientType==='pro'?'individual':'business',createdAt:Date.now(),guideId},
          }));
        },{service,clientType,wasGuided,guideId});
        const attempts=[];
        await ctx.route('**/*',async route=>{
          const req=route.request(),url=new URL(req.url());
          if(req.method()==='POST' && url.origin===origin && url.pathname==='/api/automation/intake'){
            attempts.push({body:req.postDataJSON(),headers:await req.allHeaders()});
            return route.fulfill({status:422,json:{error:'Simulation locale.'}});
          }
          if(req.method()!=='GET'||url.origin!==origin||url.pathname.startsWith('/api/'))return route.abort();
          // Exercise Chromium's real cookie jar with the exact production form HTML.
          // --published-edge reads the response served by the external preview itself.
          if(!process.argv.includes('--published-edge') && req.isNavigationRequest() && ['/demarrer/','/demarrer/application/'].includes(url.pathname)){
            const upstream=await route.fetch();
            const headers=new Headers(upstream.headers());
            headers.delete('set-cookie');headers.delete('content-encoding');headers.delete('content-length');
            const raw=new Response(await upstream.body(),{status:upstream.status(),headers});
            const output=await offerIntakeBrief(new Request(url,{headers:await req.allHeaders()}),{next:()=>raw}) || raw;
            return route.fulfill({status:output.status,headers:Object.fromEntries(output.headers),body:Buffer.from(await output.arrayBuffer())});
          }
          return route.continue();
        });
        const page=await ctx.newPage();
        const path=origin+(service==='application'?'/demarrer/application/?offre=':'/demarrer/?service=site&offre=')+tier;
        await page.goto(path+(wasGuided?'&fw_guide='+guideId:''));
        const cookie=async()=> (await ctx.cookies(origin)).find(c=>c.name==='__Host-fw-offer-guide');
        if(wasGuided){
          const present=await cookie();
          assert.equal(present?.value,service+'.'+guideId);
          assert.equal(present.httpOnly,true);assert.equal(present.secure,true);
        } else assert.equal(await cookie(),undefined);
        if(scenario==='abandoned'){
          await page.goto(path); // Same tab retains its old assistantBrief.
          assert.equal(await cookie(),undefined);
        }
        if(scenario==='overlap'){
          const second=await ctx.newPage();
          const otherId=randomBytes(16).toString('hex');
          await second.goto(path+'&fw_guide='+otherId);
          assert.equal((await cookie()).value,service+'.'+otherId);
          await second.close();
        }
        await page.waitForFunction(l=>document.documentElement.lang===l,lang);
        const form=page.locator('form.flow-card');
        await page.waitForSelector('astro-island:not([ssr]) form fieldset:not([disabled])');
        await form.locator('[name=clientType]').selectOption(clientType);
        await form.locator('[name=contactName]').fill('Test local');
        await form.locator('[name=email]').fill('simulation@example.invalid');
        await form.locator('[name=phone]').fill('0100000000');
        await form.locator('[name=message]').fill('Vérification du parcours sur une base simulée.');
        const submit=form.locator('button[type=submit]');
        for(let i=0;i<2;i++){
          const response=page.waitForResponse(r=>r.url().endsWith('/api/automation/intake'));
          await submit.click();await response;
        }
        assert.equal(attempts.length,2);
        const before=projects.size, beforeEvents=events.length,beforeMail=mail.length,beforeProspects=prospects.length;
        let reference;
        for(const {body,headers} of attempts){
          assert.equal(headers.referer,undefined,'Published forms use no-referrer');
          assert.equal(body.assistantBrief?.service,wasGuided ? service : undefined);
          if(service==='site' && tier==='business'){
            assert.equal(body.publicQuote.version,'2026-09-11');
            assert.equal(body.publicQuote.tier,'visibility');
            assert.equal(body.planId,'professionnelle');
            assert.match(body.message,/590(?:\s| )*€ TTC/);
            await assert.rejects(intake(body),/Cette offre ne correspond pas/);
          }
          assert.equal(body.professional,clientType==='pro');
          const request=new Request(origin+'/api/automation/intake',{method:'POST',headers,body:JSON.stringify(body)});
          const receive=async req=>{
            const row=await intake(await req.json());
            assert.equal(row.clientType,clientType==='pro'?'PROFESSIONAL':'INDIVIDUAL');
            if(includesBrief)assert.ok(row.message.includes('Public indiqué : '+(clientType==='pro'?'Particulier':'Entreprise')));
            else assert.equal(row.message,body.message);
            assert.ok(row.message.includes('Vérification du parcours sur une base simulée.'));
            assert.equal(row.offerSnapshot.publicQuote.service,service);
            if(service==='site'){
              assert.equal(row.setupCents,{essentielle:29900,business:59000,premium:99000}[tier]);
              assert.equal(row.offerSnapshot.publicQuote.tier,body.publicQuote.tier);
            } else {
              assert.equal(body.applicationTier,tier);
              assert.equal(row.offerSnapshot.quoteOnly,true);
              assert.ok(row.message.includes({essentielle:'1 990 à 4 990',business:'4 990 à 9 990',premium:'Au-delà de 9 990'}[tier]));
            }
            return Response.json({projectId:row.id},{status:201});
          };
          const response=await offerIntakeBrief(request,{next:receive}) || await receive(request);
          assert.equal(response.status,201);
          const {projectId}=await response.json();
          if(reference)assert.equal(reference,projectId);
          reference=projectId;
        }
        assert.equal(projects.size,before+1);
        assert.equal(events.length,beforeEvents+1);assert.equal(mail.length,beforeMail+1);
        assert.equal(prospects.length,beforeProspects+Number(clientType==='pro'));
        console.log(service,tier,clientType,scenario,lang,'2 attempts, 1 CRM project, 1 receipt queued locally');
      } finally {await ctx.close();}
    }
  } finally {await browser.close();}
} finally {await rm(dir,{recursive:true,force:true});}
