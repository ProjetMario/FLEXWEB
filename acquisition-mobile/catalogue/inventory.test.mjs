import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSitemap, serializeSitemap, mergeShard } from './inventory.mjs';

const ns='http://www.sitemaps.org/schemas/sitemap/0.9';
const loc='https://flex-web.fr/applications/ios/';
const entry={loc,lastmod:'2026-10-28'};
const row=(fields)=>'<url>'+Object.entries(fields).map(([k,v])=>'<'+k+'>'+v+'</'+k+'>').join('')+'</url>';
const xml=(rows)=>'<urlset xmlns="'+ns+'">'+rows.join('')+'</urlset>';

test('validate canonical, distinct URLs and the sitemap namespace',()=>{
  assert.deepEqual(parseSitemap(xml([row(entry)])),[entry]);
  assert.throws(()=>parseSitemap(xml([row(entry),row(entry)])),/Doublon/);
  for(const value of ['https://www.flex-web.fr/applications/ios/',loc+'?q=x',loc+'#faq','https://flex-web.fr:443/applications/ios/']){
    assert.throws(()=>parseSitemap(xml([row({loc:value})])));
  }
  assert.throws(()=>parseSitemap(xml([row(entry)]).replace(ns,'https://example.com/')));
  assert.throws(()=>parseSitemap(xml([row({...entry,news:'unreviewed-extension'})])));
  assert.throws(()=>parseSitemap('<!DOCTYPE urlset>'+xml([row(entry)])));
});

test('recognize the sitemap index independently from an HTML URL set',()=>{
  const child='https://flex-web.fr/sitemaps/territoires-1.xml';
  const doc='<sitemapindex xmlns="'+ns+'"><sitemap><loc>'+child+'</loc></sitemap></sitemapindex>';
  assert.deepEqual(parseSitemap(doc,true),[{loc:child}]);
  assert.throws(()=>parseSitemap(doc));
  assert.throws(()=>parseSitemap(doc.replace(child,loc),true));
});

test('keep known candidate dates; do not assign an archive date to a changed page with unknown modification time',()=>{
  const updated={loc,lastmod:'2026-11-23'}, elsewhere={loc:'https://flex-web.fr/applications/android/',lastmod:'2026-10-25'};
  const additions=[{loc:'https://flex-web.fr/realisations/footnation/',lastmod:'2026-11-23'}];
  assert.deepEqual(mergeShard([entry,elsewhere],new Map([[loc,updated]]),additions),
    {changed:true,entries:[updated,elsewhere,...additions]});
  assert.deepEqual(mergeShard([entry],new Map([[loc,{loc}]])),{changed:true,entries:[{loc}]});
  assert.deepEqual(mergeShard([entry,elsewhere],new Map([[loc,{...entry}]])),{changed:false,entries:[entry,elsewhere]});
});

const xhtml='http://www.w3.org/1999/xhtml';
const origin='https://flex-web.fr';
const alternates={fr:'/applications/ios/',en:'/en/applications/ios/'};
const qualified=(body)=>'<urlset xmlns="'+ns+'" xmlns:h="'+xhtml+'">'+body+'</urlset>';
const link=(lang,href,attrs='')=>'<h:link rel="alternate" hreflang="'+lang+'" href="'+href+'"'+attrs+'/>';
const french=link('fr',loc);
const english=link('en',origin+alternates.en);
const translated=(links)=>qualified('<url><loc>'+loc+'</loc>'+links+'</url>');
const declaration='<?xml version="1.0" encoding="UTF-8"?>';

test('preserve the existing byte format for sitemaps and indexes without alternates',()=>{
  assert.equal(serializeSitemap([entry]),declaration+xml([row(entry)])+'\n');
  const child=origin+'/sitemaps/english-1.xml';
  const xmlIndex='<sitemapindex xmlns="'+ns+'"><sitemap><loc>'+child+'</loc></sitemap></sitemapindex>';
  assert.equal(serializeSitemap(parseSitemap(xmlIndex,true),true),declaration+xmlIndex+'\n');
  for(const rows of [[{...entry,image:'unknown extension'}],[entry,entry],[{loc:loc+'?input=1'}]]){
    assert.throws(()=>serializeSitemap(rows));
  }
});

test('parse XHTML by namespace URI and serialize local alternate paths as canonical absolute URLs',()=>{
  const ordinary={loc:origin+'/about/',priority:'0.3',changefreq:'monthly'};
  const doc=qualified('<url>'+english+'<loc>'+loc+'</loc>'+french+'<lastmod>'+entry.lastmod+'</lastmod></url>'+row(ordinary));
  const entries=[{...entry,alternates},ordinary];
  assert.deepEqual(parseSitemap(doc),entries);
  const serialized=serializeSitemap(entries);
  assert.deepEqual(parseSitemap(serialized),entries);
  assert.ok(serialized.includes('xmlns:xhtml="'+xhtml+'"'));
  assert.ok(serialized.includes('<xhtml:link rel="alternate" hreflang="en" href="'+origin+alternates.en+'"/>'));
  assert.ok(serialized.includes(row(ordinary)));
  const localDeclaration=translated(french+english).replace(' xmlns:h="'+xhtml+'"','')
    .replaceAll('<h:link','<h:link xmlns:h="'+xhtml+'"');
  assert.deepEqual(parseSitemap(localDeclaration),[{loc,alternates}]);
});

test('accept only complete self-referencing fr/en pairs of canonical page URLs',()=>{
  for(const links of [french,english,french+french+english,english+english+french,
    french+link('en',loc),link('fr',origin+'/autre/')+english,
    french+link('en','/en/applications/ios/'),french+link('de',origin+alternates.en),
    french+link('EN',origin+alternates.en),french+link('en','https://example.com/'),
    french+link('en',origin+alternates.en+'#part'),french+link('en',origin+alternates.en+'?q=a'),
    french+link('en','https://www.flex-web.fr/en/'),french+link('en',origin+'/sitemap.xml')]){
    assert.throws(()=>parseSitemap(translated(links)),undefined,links);
  }
  for(const paths of [{}, {fr:alternates.fr}, {...alternates,de:'/de/'}, {...alternates,en:origin+alternates.en},
    {...alternates,en:alternates.fr}, {fr:'/other/',en:'/en/other/'}]){
    assert.throws(()=>serializeSitemap([{loc,alternates:paths}]));
  }
  assert.throws(()=>serializeSitemap([{loc,alternates}],true));
});

test('reject unknown namespaces, attributes and misplaced or nonempty XHTML links',()=>{
  const valid=translated(french+english);
  const index='<sitemapindex xmlns="'+ns+'" xmlns:h="'+xhtml+'"><sitemap><loc>'+origin+'/sitemaps/english-1.xml</loc>'+english+'</sitemap></sitemapindex>';
  assert.throws(()=>parseSitemap(index,true));
  for(const doc of [valid.replace(xhtml,'https://example.org/xml'),valid.replace('h:link','h:image'),
    valid.replace('h:link','link'),valid.replace('rel="alternate"','rel="canonical"'),
    valid.replace(' hreflang="fr"',''),valid.replace('hreflang="fr"','hreflang="fr" hreflang="fr"'),
    valid.replace(' href=', ' h:href='),valid.replace(french,link('fr',loc,' title="extra"')),
    valid.replace(french,french.replace('/>','>texte</h:link>')),
    valid.replace(french,french.replace('/>','><loc>'+loc+'</loc></h:link>')),
    qualified(french+'<url><loc>'+loc+'</loc></url>'),qualified('<url><loc>'+loc+french+'</loc></url>')]){
    assert.throws(()=>parseSitemap(doc),undefined,doc);
  }
});

test('retain or update alternate pairs during a shard merge',()=>{
  const old={...entry,alternates};
  const next={loc,lastmod:'2026-12-01'};
  const unchanged=mergeShard([old],new Map([[loc,{...entry}]]));
  assert.equal(unchanged.changed,false);
  assert.equal(unchanged.entries[0],old);
  assert.deepEqual(mergeShard([old],new Map([[loc,next]])),{changed:true,entries:[{...next,alternates}]});
  const updated={...entry,alternates:{fr:alternates.fr,en:'/en/ios/'}};
  assert.deepEqual(mergeShard([old],new Map([[loc,updated]])),{changed:true,entries:[updated]});
  assert.deepEqual(mergeShard([entry],new Map([[loc,old]])),{changed:true,entries:[old]});
});
