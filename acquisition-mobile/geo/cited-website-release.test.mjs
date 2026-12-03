import assert from 'node:assert/strict';
import test from 'node:test';
import {applyDelta,datedSitemaps} from './cited-website-release.mjs';
import {territorialWebsiteRoutes,websiteNavigationAssetPath,websiteNavigationSourcePath} from './cited-website-quotes.mjs';
import {websiteQuoteRevisionFor} from '../src/data/cited-website-quotes.mjs';
import pilot from './cited-website-preview.json' with {type:'json'};
import {filePath,sha,site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {edgeFolder} from '../redesign/contact/delta.mjs';
import {parseSitemap} from '../catalogue/inventory.mjs';

const edge = 'd'.repeat(64);
const pages = territorialWebsiteRoutes.map(filePath);
const child = '/sitemaps/territoires-1.xml';
const index = '/sitemap.xml';
const excluded = '/creation-site-internet-pas-cher/';
const protectedPaths = [websiteNavigationSourcePath, filePath(excluded), '/index.html','/demarrer/index.html',
  '/api/devis/index.html', edgeFolder + 'manifest.json',edgeFolder + edge + '.eszip'];
const old = Object.fromEntries([...pages,child,index,...protectedPaths].map(path => [path,sha(Buffer.from(path))]));
const pilotPaths = pages.filter(path => Object.hasOwn(pilot.changes,path));
assert.equal(pages.length,228);
assert.equal(pilotPaths.length,2);

function makeReceipt(source, paths) {
  const files = {...source};
  const changes = {};
  for (const path of paths) {
    const to = path === websiteNavigationAssetPath ? pilot.changes[path].to : sha(Buffer.from('reviewed ' + path));
    changes[path] = {from:source[path],to};
    files[path] = to;
  }
  return {site,edge,changes,before:digestOf(source),after:digestOf(files)};
}

for (const partial of [false,true]) {
  test(partial ? 'reprise sur le pilote publié avec ses deux hashes et son asset' : 'couverture des 228 fiches sur la production initiale', () => {
    const source = {...old};
    if (partial) {
      for (const path of [...pilotPaths,websiteNavigationAssetPath]) source[path] = pilot.changes[path].to;
    }
    const required = partial ? pages.filter(path => !pilotPaths.includes(path)) : [...pages,websiteNavigationAssetPath];
    assert.equal(required.filter(path => path.endsWith('index.html')).length,partial ? 226 : 228);
    for (const xml of [[],[child],[child,index]]) {
      const expected = [...required,...xml];
      const receipt = makeReceipt(source,expected);
      const files = applyDelta(source,receipt);
      assert.equal(Object.keys(files).length,Object.keys(source).length + (partial ? 0 : 1));
      assert.equal(files[websiteNavigationAssetPath],pilot.changes[websiteNavigationAssetPath].to);
      for (const path of protectedPaths) assert.equal(files[path],source[path]);
      assert.throws(() => applyDelta({...source,'/concurrent.html':source[child]},receipt));
      assert.throws(() => applyDelta(source,makeReceipt(source,expected.slice(1))));
      for (const path of protectedPaths) {
        assert.throws(() => applyDelta(source,makeReceipt(source,[...expected,path])));
      }
    }
    const known = {...source,[child]:partial ? pilot.changes[child].to : pilot.changes[child].from};
    assert.throws(() => applyDelta(known,makeReceipt(known,required)),/Missing revised territories sitemap/);
    if (partial) {
      for (const path of [...pilotPaths,websiteNavigationAssetPath]) {
        assert.throws(() => applyDelta(source,makeReceipt(source,[...required,path])));
      }
      const wrong = {...source,[websiteNavigationAssetPath]:sha(Buffer.from('foreign bytes'))};
      assert.throws(() => applyDelta(wrong,makeReceipt(wrong,required)));
    }
  });
}

const ns = ' xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
function childXML(dates) {
  return '<urlset' + ns + '>' + [...territorialWebsiteRoutes,excluded].map(route => {
    const date = dates(route);
    return '<url><loc>https://flex-web.fr' + route + '</loc>' +
      (date ? '<lastmod>' + date + '</lastmod>' : '') + '<priority>0.7</priority></url>';
  }).join('') + '</urlset>';
}
function indexXML(date) {
  return '<sitemapindex' + ns + '><sitemap><loc>https://flex-web.fr' + child +
    '</loc>' + (date ? '<lastmod>' + date + '</lastmod>' : '') + '</sitemap></sitemapindex>';
}

test('dates exactes des deux lots et conservation des entrées hors périmètre et des révisions ultérieures', () => {
  const later = territorialWebsiteRoutes.find(route => websiteQuoteRevisionFor(route) === '2026-12-03');
  const current = route => route === later || route === excluded ? '2026-12-08T11:00:00Z' : '';
  const initial = childXML(current);
  const expected = childXML(route => current(route) || websiteQuoteRevisionFor(route));
  for (const date of ['', '2026-11-30', '2026-12-09']) {
    const before = indexXML(date);
    const result = datedSitemaps(initial,before);
    assert.equal(result.childXML,expected);
    assert.equal(result.indexXML,date === '2026-11-30' ? indexXML('2026-12-03') : before);
    assert.deepEqual(datedSitemaps(expected,result.indexXML),result);
  }
  assert.equal(parseSitemap(expected).length,229);
});
