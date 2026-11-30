import assert from 'node:assert/strict';
import {test} from 'node:test';
import offerIntakeBrief from '../../netlify/edge-functions/offer-intake-brief.js';
import {enrichOfferIntake} from './brief.mjs';

const endpoint = 'https://flex-web.fr/api/automation/intake';
const now = 1_800_000_000_000;
const id='00112233445566778899aabbccddeeff';
const cookie='__Host-fw-offer-guide';
const navigation='site.'+id;
const brief = {guideId:id,version:1, service:'site', audience:'individual', scope:'integrate', createdAt:now};
const sample = {
  requestKey:'daf9ce42-7944-48a5-aea6-2435ed58c483', accessToken:'a'.repeat(64),
  clientType:'pro', professional:true, planId:'essentielle', source:'site',
  publicQuote:{service:'site', version:'2026-09-24-ttc', tier:'simple', options:[]},
  privacyConsent:true, message:'Essentielle · 299 € TTC\n\nBesoin du client :\nUn formulaire de contact et trois pages.',
};
const makeRequest = (data, extra = {}) => new Request(endpoint, {
  method:'POST', headers:{'content-type':'application/json',origin:'https://flex-web.fr'}, body:JSON.stringify(data), ...extra,
});

test('only reviewed codes are rendered and the confirmed service, offer, profile and text stay authoritative', () => {
  const original = {...sample,assistantBrief:brief};
  const result = enrichOfferIntake(original, navigation, now);
  assert.deepEqual(original.assistantBrief,brief);
  assert.deepEqual({...result,message:sample.message},sample);
  assert.match(result.message, /Public indiqué : Particulier/);
  assert.match(result.message, /Relier le site au CRM/);
  assert.match(result.message,/^Essentielle · 299 € TTC\n/);
  assert.ok(result.message.endsWith('\n\nBesoin du client :\nUn formulaire de contact et trois pages.'));
  assert.deepEqual(enrichOfferIntake(original,navigation,now),result);
  assert.equal(enrichOfferIntake(result,navigation,now),result);
});

test('expired, unknown, foreign service or incomplete contexts are removed, leaving valid native submissions intact', () => {
  for (const context of [null, [], {}, {...brief,createdAt:now-1_800_001},{...brief,createdAt:now+1},
    {...brief,service:'application'},{...brief,audience:'__proto__'},{...brief,scope:'unknown'},
    {...brief,freeText:'unexpected'},{...brief,version:2},{...brief,createdAt:String(now)}]) {
    assert.deepEqual(enrichOfferIntake({...sample,assistantBrief:context},navigation,now),sample);
  }
  for (const msg of ['', 'Too short', 'x'.repeat(2998), 'x'.repeat(3001)]) {
    assert.equal(enrichOfferIntake({...sample,assistantBrief:brief,message:msg},navigation,now).message,msg);
  }
});

test('edge routes only the intake JSON; unchanged bytes remain usable on original request', async () => {
  const pass = {next:() => assert.fail('No overridden downstream request expected')};
  for (const request of [new Request(endpoint), new Request(endpoint,{method:'OPTIONS'}),new Request(endpoint+'/other',{method:'POST'}),
    makeRequest(sample),makeRequest(sample,{body:'broken json'}),makeRequest(sample,{headers:{'content-type':'text/plain'}}),
    makeRequest(sample,{body:'x'.repeat(24001)})]) {
    const original = await request.clone().text();
    assert.equal(await offerIntakeBrief(request,pass),undefined);
    assert.equal(await request.text(),original);
  }
});

test('the existing chain receives one request with its native session and returns its original status and headers', async () => {
  for (const service of ['site','application']) {
    const data = {...sample,publicQuote:{...sample.publicQuote,service},assistantBrief:{...brief,service,createdAt:Date.now()}};
    const input=makeRequest(data);
    input.headers.set('cookie',cookie+'='+service+'.'+id);
    input.headers.set('content-length',String((await input.clone().arrayBuffer()).byteLength));
    let calls=0;
    const output=Response.json({projectId:'local'},{status:201,headers:{'x-test':'keep'}});
    const result=await offerIntakeBrief(input,{next:async modified=>{
      calls++;
      assert.equal(modified.url,input.url);
      assert.equal(modified.headers.get('origin'),'https://flex-web.fr');
      assert.equal(modified.headers.has('content-length'),false);
      const sent=await modified.json();
      assert.equal(sent.assistantBrief,undefined);
      assert.equal(sent.requestKey,sample.requestKey);
      assert.match(sent.message, service === 'site' ? /Relier le site au CRM/ : /Connecter l’application aux outils métier/);
      return output;
    }});
    assert.equal(calls,1);
    assert.equal(result,output);
  }
});

test('only the published Business contract receives the version that prices its final selection at 590 euros', async () => {
  const quote={service:'site',version:'2026-09-11',tier:'visibility',options:[]};
  const business={...sample,planId:'professionnelle',publicQuote:quote};
  const expected={...business,publicQuote:{...quote,version:'2026-09-24-ttc'}};
  assert.deepEqual(enrichOfferIntake(business),expected);
  assert.equal(enrichOfferIntake(expected),expected);
  for(const other of [{...business,planId:'achat'},
    ...[{service:'application'},{tier:'complete'},{tier:'simple'},{version:'2026-09-11-ttc'},{version:'2026-09-24-ttc'}]
      .map(change=>({...business,publicQuote:{...quote,...change}}))]) {
    assert.equal(enrichOfferIntake(other),other);
  }
  const result=await offerIntakeBrief(makeRequest(business),{next:async req=>{
    assert.deepEqual(await req.json(),expected);
    return Response.json({ok:true});
  }});
  assert.equal(result.status,200);
});

test('guide navigation sets a private cookie without modifying the HTML and ordinary fresh visits are untouched', async () => {
  const body='<!doctype html><meta name="referrer" content="no-referrer"><form></form>';
  const headers={'content-type':'text/html','set-cookie':'other=value; Secure','referrer-policy':'no-referrer'};
  const downstream={next:async()=>new Response(body,{headers})};
  for (const [form,service] of [['/demarrer/?service=site','site'],['/demarrer/application/?offre=business','application']]) {
    const plain=new Request('https://flex-web.fr'+form);
    assert.equal(await offerIntakeBrief(plain,downstream),undefined);
    const marked=new Request(plain.url+'&fw_guide='+id);
    const res=await offerIntakeBrief(marked,downstream);
    assert.equal(await res.text(),body);
    assert.equal(res.headers.get('referrer-policy'),'no-referrer');
    assert.equal(res.headers.get('cache-control'),'private, no-store');
    assert.deepEqual(res.headers.getSetCookie(),[headers['set-cookie'],cookie+'='+service+'.'+id+'; Path=/; Max-Age=1800; HttpOnly; Secure; SameSite=Strict']);
    for(const extra of [{'sec-fetch-dest':'image'},{'sec-purpose':'prefetch;prerender'}]) {
      assert.equal(await offerIntakeBrief(new Request(marked.url,{headers:extra}),downstream),undefined);
    }
    const stale=new Request(plain,{headers:{cookie:cookie+'='+service+'.'+id}});
    const cleared=await offerIntakeBrief(stale,downstream);
    assert.equal(await cleared.text(),body);
    assert.equal(cleared.headers.getSetCookie()[1],cookie+'=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict');
    assert.equal(cleared.headers.get('cache-control'),'private, no-store');
  }
});

test('after abandonment or a concurrent guide, a stale brief adds no text and direct Business still works without a Referer', async () => {
  const data={...sample,planId:'professionnelle',publicQuote:{...sample.publicQuote,version:'2026-09-11',tier:'visibility'},
    assistantBrief:{...brief,createdAt:Date.now()}};
  const other='ffeeddccbbaa99887766554433221100';
  for(const cookies of ['',cookie+'=site.'+other,cookie+'=application.'+id,cookie+'='+navigation+'; '+cookie+'=site.'+other]) {
    const req=makeRequest(data);
    if(cookies)req.headers.set('cookie',cookies);
    assert.equal(req.headers.has('referer'),false);
    await offerIntakeBrief(req,{next:async received=>{
      const sent=await received.json();
      assert.equal(sent.message,data.message);assert.equal(sent.assistantBrief,undefined);
      assert.equal(sent.publicQuote.version,'2026-09-24-ttc');assert.equal(sent.publicQuote.tier,'visibility');
      return Response.json({});
    }});
  }
});
