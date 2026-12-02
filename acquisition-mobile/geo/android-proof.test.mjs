import assert from 'node:assert/strict';
import test from 'node:test';
import {applyAndroidProof, androidProofRoutes} from './android-proof.mjs';
import {androidProofDate, androidProofFor, renderAndroidProof} from '../src/data/android-proof.mjs';

const apple = 'https://apps.apple.com/fr/app/footnation-football-clubs/id6803557829';
const gallery = '<section class="gallery"><img src="/images/footnation/fr-iphone-2.jpg" alt="Profil iPhone"><a href="' + apple + '">App Store</a></section>';
const otherScript = '<script type="application/json">{ "key": "FootNation <p>écran</p>" }</script>';
const offersScript = '<script type="application/ld+json"> { "@graph": [ { "@type": "Service", "offers": { "price": "1990" } } ] } </script>';
const quote = '<a data-conversion-event="quote_click" href="/demarrer/application/">Devis</a>';
const protectedItems = [otherScript, offersScript, quote];
const schemaPattern = /<script id="case-schema" type="application\/ld\+json">([\s\S]*?)<\/script>/;

function fixture(route) {
  const {lang} = androidProofFor(route);
  const caseRoute = lang === 'fr' ? '/realisations/footnation/' : '/en/case-studies/footnation/';
  const caseLink = '<a href="' + caseRoute + '">FootNation</a>';
  const teaser = '<section class="case"><h2>FootNation</h2><p>Projet mobile</p>' + caseLink + '</section>';
  let content = teaser, schema = '';
  if (route === '/creation-application-mobile/' || route === '/en/applications/') {
    content = '<section><p class="fw-price-proof">FootNation ' + caseLink + ' <a href="' + apple + '">App Store</a></p></section>';
    if (lang === 'en') content += teaser;
  } else if (route === caseRoute) {
    const graph = [{'@type':'Article','@id':'https://flex-web.fr' + route + '#article',datePublished:'2026-11-23',dateModified:'2026-11-30',
      citation:apple,image:['/images/footnation/fr-iphone-2.jpg'],about:{'@type':'MobileApplication',name:'FootNation',url:apple,
        operatingSystem:'iOS, iPadOS',publisher:{'@type':'Organization',name:'FLEX IMMO'}}}, {'@type':'BreadcrumbList','@id':'#breadcrumbs'}];
    schema = '<script id="case-schema" type="application/ld+json">' + JSON.stringify({'@graph':graph}) + '</script>';
    content = '<article><header><p class="date"><time data-cms datetime="2026-11-30">2026-11-30</time></p></header>' + gallery
      + '<section class="stores"><h2>FootNation</h2><ul><li><a href="' + apple + '">France</a></li></ul></section></article>';
  }
  if (route !== caseRoute) {
    const dateClass = route === '/creation-application-mobile/' ? 'offer-note' : 'review';
    content += '<p class="' + dateClass + '"><time data-cms datetime="2026-11-23">2026-11-23</time></p>';
  }
  return '<!DOCTYPE html><html lang="' + lang + '"><head><link rel="canonical" href="https://flex-web.fr' + route + '">'
    + offersScript + schema + '</head><body><nav>' + caseLink + '</nav><main>' + content + quote + '</main>' + otherScript + '</body></html>';
}

for (const route of androidProofRoutes) {
  test('A single localised source is added in its editorial context: ' + route, () => {
    const html = fixture(route);
    const next = applyAndroidProof(html, route);
    assert.equal(applyAndroidProof(next, route), next);
    assert.equal(next.split('data-footnation-android-proof').length - 1, 1);
    for (const fragment of protectedItems) assert.ok(next.includes(fragment));
    const markup = renderAndroidProof(route);
    const {appleLabel,href,lang} = androidProofFor(route);
    const updatedTime = 'datetime="' + androidProofDate + '">' + (lang === 'fr' ? '2 décembre 2026' : '2 December 2026');
    assert.ok(next.includes(updatedTime));
    const market = route.includes('suisse-romande') ? 'CH' : route.includes('belgique-francophone') ? 'BE' : 'FR';
    const link = new URL(href);
    assert.equal(link.origin + link.pathname, 'https://play.google.com/store/apps/details');
    assert.deepEqual(Object.fromEntries(link.searchParams), {id:'com.footnation.app',hl:lang,gl:market});
    if (route.endsWith('/footnation/')) {
      assert.ok(next.includes(gallery));
      assert.ok(next.includes('<p>' + appleLabel + '</p><ul>'));
      assert.ok(next.includes('</ul>' + markup + '</section>'));
      const [article,breadcrumb] = JSON.parse(next.match(schemaPattern)[1])['@graph'];
      assert.deepEqual(breadcrumb, {'@type':'BreadcrumbList','@id':'#breadcrumbs'});
      assert.equal(article.datePublished, '2026-11-23');
      assert.equal(article.dateModified, androidProofDate);
      assert.deepEqual(article.image, ['/images/footnation/fr-iphone-2.jpg']);
      assert.equal(article.about.publisher.name, 'FLEX IMMO');
      assert.equal(article.about.url, apple);
      assert.deepEqual(article.citation, [apple,href]);
      assert.deepEqual(article.about.downloadUrl, [apple,href]);
      assert.deepEqual(article.about.operatingSystem, ['iOS','iPadOS','Android']);
    } else {
      assert.equal(next.replace(markup, '').replace(updatedTime, 'datetime="2026-11-23">2026-11-23'), html);
      const target = route === '/creation-application-mobile/' || route === '/en/applications/' ? '</a></p>' : '</a>';
      assert.ok(next.includes(target + markup + '</section>'));
    }
  });
}

test('Reject an unrelated route, a wrong canonical, a misplaced or conflicting proof', () => {
  const route = '/applications/android/';
  const original = fixture(route);
  assert.throws(() => applyAndroidProof(original, '/demarrer/application/'), /route/);
  assert.throws(() => applyAndroidProof(original.replace('https://flex-web.fr' + route, 'https://flex-web.fr/'), route));
  assert.throws(() => applyAndroidProof(original.replace('</nav>', renderAndroidProof(route) + '</nav>'), route), /outside/);
  assert.throws(() => applyAndroidProof(applyAndroidProof(original, route).replace('&amp;gl=FR', '&amp;gl=CH'), route));
});

test('Preserve additional citations and an existing newer revision', () => {
  const route = '/realisations/footnation/';
  const html = fixture(route).replaceAll('2026-11-30', '2027-01-03')
    .replace('"citation":"' + apple + '"', '"citation":["https://example.org/study","' + apple + '"]');
  const value = applyAndroidProof(html, route);
  const [article] = JSON.parse(value.match(schemaPattern)[1])['@graph'];
  assert.deepEqual(article.citation, ['https://example.org/study',apple,androidProofFor(route).href]);
  assert.equal(article.dateModified, '2027-01-03');
  assert.ok(value.includes('<time data-cms datetime="2027-01-03">2027-01-03</time>'));
});
