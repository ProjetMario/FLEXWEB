// Exercise the production reports on a disposable PostgreSQL cluster over a private Unix socket.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {buildQuoteMessage, declaredSources} from '../../src/lib/declared-source.mjs';
import {enrichOfferIntake} from '../assistant-offre/brief.mjs';

const bin = execFileSync('pg_config', ['--bindir'], {encoding:'utf8'}).trim();
const executable = (name, args, options = {}) => execFileSync(join(bin, name), args, {encoding:'utf8', ...options});
const report = name => readFileSync(new URL(name, import.meta.url),'utf8').trim().replace(/;$/, '');
const sqlText = value => "'" + value.replaceAll("'","''") + "'";

test('les rapports privés conservent les sources déclarées et distinguent les canaux de réception', () => {
  const root = mkdtempSync(join(tmpdir(), 'fw-devis-'));
  const db = join(root, 'db');
  let started = false;
  try {
    executable('initdb', ['-D',db,'-U','report_test','--auth=trust','--encoding=UTF8','--locale=C','--no-sync']);
    executable('pg_ctl', ['-D',db,'-l',join(root,'postgres.log'),'-o',"-k '" + root + "' -c listen_addresses='' -p 54820",'-w','start']);
    started = true;
    const inputs = [];
    const add = (message, snapshot, events) => inputs.push({message,snapshot,events});
    const snapshot = {publicQuote:{service:'site',version:'2026-09-24-ttc'}};
    const declared = value => buildQuoteMessage({summary:'Site vitrine.',declaredSource:value}, 'Besoin fictif.');
    for (const source of declaredSources) {
      const message = declared(source.value);
      add(message,snapshot,['INTAKE']);
      const id = '1'.repeat(32);
      const data = {message,publicQuote:snapshot.publicQuote,assistantBrief:{version:1,service:'site',
        audience:'business',scope:'launch',createdAt:Date.now(),guideId:id}};
      const enriched = enrichOfferIntake(data,'site.' + id);
      assert.ok(enriched.message.includes('Indications de l’assistant'));
      add(enriched.message,snapshot,['INTAKE']);
    }
    // Free text, an absent declaration and a legacy project cannot imply a declared source.
    add(declared('') + '\nDécouverte déclarée par le client : ChatGPT.', snapshot, ['INTAKE']);
    add(declared('chatgpt').replace('ChatGPT.', 'Google ou Bing.'),snapshot,['INTAKE','INTAKE']);
    add(declared(''), snapshot, ['PLUGIN_CONFIRMED','INTAKE','PLUGIN_CONFIRMED']);
    add(declared(''), {}, []);
    const date = "(((CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Paris')::date - 1 + time '12:00') AT TIME ZONE 'Europe/Paris') AT TIME ZONE 'UTC'";
    const rows = inputs.map(({message,snapshot},i) =>
      '(' + [i,sqlText(message),sqlText(JSON.stringify(snapshot))+'::jsonb',date].join(',') + ')');
    const events = inputs.flatMap(({events},i) => events.map(type => '(' + i + ',' + sqlText(type) + ')'));
    const aggregate = file => 'SELECT jsonb_agg(to_jsonb(result)) FROM (\n' + report(file) + '\n) AS result;';
    const statements = [
      'CREATE TEMP TABLE "SalesProject" (id integer, message text, "offerSnapshot" jsonb, "createdAt" timestamp);',
      'CREATE TEMP TABLE "AutomationEvent" ("projectId" integer, type text);',
      'INSERT INTO "SalesProject" VALUES ' + rows.join(',') + ';',
      'INSERT INTO "AutomationEvent" VALUES ' + events.join(',') + ';',
      aggregate('devis-par-mois.sql'), aggregate('devis-formulaires-28j.sql'),
      // On this Paris autumn clock change, both UTC times are on the eve of
      // different local dates. Only the first project falls on October 25.
      `INSERT INTO "SalesProject" VALUES (-1,'','{}','2020-10-24 22:30:00'),(-2,'','{}','2020-10-25 23:30:00');`,
      "SET flexweb.rapport_fin = '2020-10-25';", aggregate('devis-formulaires-28j.sql'),
    ];
    const output = executable('psql', ['-X','-qAt','-v','ON_ERROR_STOP=1','-h',root,'-p','54820','-U','report_test','-d','postgres'],
      {input:statements.join('\n')});
    const [monthly,daily,past] = output.trim().split('\n').map(line => JSON.parse(line));
    const counts = new Map();
    for (const row of monthly) counts.set(row.source_declaree,(counts.get(row.source_declaree) ?? 0) + row.demandes_recues);
    for (const source of declaredSources)
      assert.equal(counts.get(source.value === 'recommendation' ? 'referral' : source.value),2,source.value);
    assert.equal(counts.get('search'),1);
    assert.equal(counts.get('unknown'),3);
    assert.equal(daily.length,28);
    assert.equal(past.length,28);
    assert.equal(past.at(-1).jour_paris,'2020-10-25');
    assert.equal(past.at(-1).autres_indetermines,1);
    assert.equal(past.reduce((sum,row)=>sum+row.projets_enregistres_bruts,0),1);
    const day = daily.at(-1);
    assert.equal(day.projets_enregistres_bruts,inputs.length);
    assert.equal(day.plugin_confirme,1);
    assert.equal(day.devis_web_contrat_public,inputs.length-2);
    assert.equal(day.autres_indetermines,1);
    for (const row of daily)
      assert.equal(row.projets_enregistres_bruts, row.plugin_confirme + row.devis_web_contrat_public + row.autres_indetermines);
    for (const row of daily.slice(0,-1)) assert.equal(row.projets_enregistres_bruts,0);
  } finally {
    try { if (started) executable('pg_ctl',['-D',db,'-m','immediate','-w','stop']); }
    finally { rmSync(root,{recursive:true,force:true}); }
  }
});
