import assert from 'node:assert/strict';
import test from 'node:test';
import {site, sha} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {edgeFolder} from '../redesign/contact/delta.mjs';
import {applyPortfolioDelta, portfolioXml} from './portfolio-evidence-release.mjs';
import {portfolioDate} from './portfolio-evidence.mjs';

const origin = 'https://flex-web.fr', ns = 'http://www.sitemaps.org/schemas/sitemap/0.9';
const indexPath = '/sitemap.xml', childPath = '/sitemaps/principal-1.xml';
const paths = ['/realisations/', '/realisations/foot-nation/'];
const row = (tag, path, date = '') => '<'+tag+'><loc>'+origin+path+'</loc>'+date+'</'+tag+'>';
const wrap = (tag, data) => '<'+tag+' xmlns="'+ns+'">'+data+'</'+tag+'>';
const old = '<lastmod>2026-11-03</lastmod>', today = '<lastmod>'+portfolioDate+'</lastmod>';
const other = row('url','/realisations/footnation/',old);
const child = date => wrap('urlset', row('url',paths[0],date) + other + row('url',paths[1],date));
const index = date => wrap('sitemapindex', row('sitemap',childPath,date) + row('sitemap','/sitemaps/sites-1.xml',old));

test('updates the dates of the two editorial rows and their parent only when required', () => {
  const x = portfolioXml(child(old), index(old));
  assert.deepEqual(x, {childXML:child(today), indexXML:index(today)});
  assert.deepEqual(portfolioXml(x.childXML, x.indexXML), x);
  assert.deepEqual(portfolioXml(child(old), index('')), {childXML:child(today), indexXML:index('')});
  assert.throws(() => portfolioXml(child(old).replace('/realisations/foot-nation/', '/contact/'), index(old)));
});

test('rejects a receipt that changes protected pages, removes one of the mandatory pages or adds a new object', () => {
  const edge = 'a'.repeat(64), source = {[edgeFolder+'manifest.json']:sha('manifest'), [edgeFolder+edge+'.eszip']:sha('edge')};
  const pages = paths.map(route => route+'index.html');
  for (const p of [...pages, childPath, indexPath, '/contact/index.html']) source[p] = sha('base'+p);
  const changes = Object.fromEntries([...pages, childPath].map(p=>[p, {from:source[p], to:sha('next'+p)}]));
  const next = {...source, ...Object.fromEntries(Object.entries(changes).map(([p,c])=>[p,c.to]))};
  const receipt = {site, base:'b'.repeat(24), edge, before:digestOf(source), after:digestOf(next), changes};
  assert.deepEqual(applyPortfolioDelta(source,receipt), next);
  for (const mutate of [
    r => {r.changes['/contact/index.html']={from:source['/contact/index.html'],to:sha('form')};},
    r => {delete r.changes[pages[1]];},
    r => {r.changes['/assets/new.js']={from:null,to:sha('new')};},
    r => {r.changes[pages[0]].from=sha('other base');},
    r => {r.after=sha('wrong manifest');},
  ]) {
    const changed = structuredClone(receipt);
    mutate(changed);
    assert.throws(() => applyPortfolioDelta(source,changed));
  }
});
