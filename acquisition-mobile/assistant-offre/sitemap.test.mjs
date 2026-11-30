import assert from 'node:assert/strict';
import {test} from 'node:test';
import {offerSitemapPath, updateOfferSitemaps} from './sitemap.mjs';

const ns = 'http://www.sitemaps.org/schemas/sitemap/0.9';
const origin = 'https://flex-web.fr';
const french = '/sitemaps/principal-1.xml', english = '/sitemaps/english-1.xml';
const row = (tag, path, other = '') => `<${tag}><loc>${origin}${path}</loc>${other}</${tag}>`;
const xml = (tag, rows) => `<?xml version="1.0"?>\r\n<${tag} xmlns="${ns}">\r\n${rows.join('\r\n')}\r\n</${tag}>\r\n`;
const dec1 = '<lastmod>2026-12-01</lastmod>', dec2 = '<lastmod>2026-12-02</lastmod>';
const target = '/en/pricing/';
const childRows = [row('url','/en/websites/',dec1), row('url',target,dec1), row('url','/en/applications/',dec1)];
const indexRows = [row('sitemap',french,dec1), row('sitemap',english,dec1)];
const input = {route:target, date:'2026-12-02', childXML:xml('urlset',childRows), indexXML:xml('sitemapindex',indexRows)};

test('one changed English URL and its own index row are the only changed bytes', () => {
  const next = updateOfferSitemaps(input);
  assert.equal(next.childXML, xml('urlset',[childRows[0],row('url',target,dec2),childRows[2]]));
  assert.equal(next.indexXML, xml('sitemapindex',[indexRows[0],row('sitemap',english,dec2)]));
  assert.deepEqual(updateOfferSitemaps({...input,...next}), next);
  for (const route of ['/creation-site-internet/','/creation-application-mobile/','/pricing/']) assert.equal(offerSitemapPath(route), french);
  for (const route of ['/en/websites/','/en/applications/','/en/pricing/']) assert.equal(offerSitemapPath(route), english);
  assert.throws(() => offerSitemapPath('/demarrer/'), /inconnue/);
});

test('a new URL date is inserted after loc while an undated index row stays identical', () => {
  const route = '/pricing/';
  const loc = `<m:loc>${origin}${route}</m:loc>`;
  const childXML = `<m:urlset xmlns:m="${ns}">\n<!-- é 📍 ${loc} -->\n<m:url>${loc}\n<m:priority>0.8</m:priority></m:url></m:urlset>`;
  const indexXML = xml('sitemapindex',[row('sitemap',french),indexRows[1]]);
  assert.deepEqual(updateOfferSitemaps({...input,route,childXML,indexXML}), {
    childXML: childXML.replace(`${loc}\n<m:priority>`,`${loc}<m:lastmod>2026-12-02</m:lastmod>\n<m:priority>`), indexXML,
  });
});

test('a page already dated that day preserves its timestamp and even an older index', () => {
  const childXML = xml('urlset',[row('url',target,'<lastmod>2026-12-02T14:25:35+01:00</lastmod>')]);
  assert.deepEqual(updateOfferSitemaps({...input,childXML}), {childXML,indexXML:input.indexXML});
});

test('an existing date preserves surrounding whitespace and a self-closing field can receive a date', () => {
  const old = '<lastmod> \n<!-- source 2026-12-01T11:12:13Z --><![CDATA[2026-12-01T11:12:13Z]]>\t</lastmod>';
  const childXML = xml('urlset',[row('url',target,old)]);
  const indexXML = xml('sitemapindex',[row('sitemap',english,'<lastmod/>')]);
  assert.deepEqual(updateOfferSitemaps({...input,childXML,indexXML}), {
    childXML: childXML.replace('[CDATA[2026-12-01T11:12:13Z','[CDATA[' + input.date), indexXML:indexXML.replace('<lastmod/>',dec2),
  });
});

test('duplicate rows or fields, missing URLs, invalid dates and backdating are rejected', () => {
  for (const changes of [
    {childXML:xml('urlset',[...childRows,childRows[0]])},
    {indexXML:xml('sitemapindex',[...indexRows,indexRows[0]])},
    {childXML:xml('urlset',[row('url',target,dec1+dec1)])},
    {childXML:xml('urlset',[childRows[0]])}, {indexXML:xml('sitemapindex',[indexRows[0]])},
    {date:'2026-02-30'}, {date:'2026-12-02T00:00:00Z'}, {date:'2026-11-30'},
    {indexXML:xml('sitemapindex',[row('sitemap',english,'<lastmod>2026-12-03</lastmod>')])},
  ]) assert.throws(() => updateOfferSitemaps({...input,...changes}));
});
