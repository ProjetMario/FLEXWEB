import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import test from 'node:test';
import {parseSitemap} from '../../acquisition-mobile/catalogue/inventory.mjs';
import {guideSlugs, revision} from '../../acquisition-mobile/geo/build-savoie-guides.mjs';
import {replaceGuide} from '../../acquisition-mobile/geo/savoie-guides-release.mjs';

const directory = process.env.FLEXWEB_TEST_BUILD || 'dist';
for (const slug of guideSlugs) {
  const route = '/journal/' + slug + '/';
  test('Le guide conserve ses trois offres dans le HTML Astro et dans la livraison ciblée ' + route, async () => {
    const html = await readFile(join(directory,route,'index.html'),'utf8');
    assert.equal(replaceGuide(html, html, route), html);
    const marked = html.replace('</article>', '<p>Accroche périmée</p></article>').replace('</body>','<!-- shell témoin --></body>');
    assert.equal(replaceGuide(marked, html, route), html.replace('</body>','<!-- shell témoin --></body>'));
    const wrongUrl = html.replace('rel="canonical" href="https://flex-web.fr/journal/', 'rel="canonical" href="https://flex-web.fr/ancienne-route/');
    assert.notEqual(wrongUrl, html);
    assert.throws(() => replaceGuide(wrongUrl, html, route));
  });
}
test('Le sitemap du build reprend la date éditoriale des trois guides', async () => {
  const xml = await readFile(join(directory, 'sitemaps/principal-1.xml'), 'utf8');
  const pages = parseSitemap(xml);
  for (const slug of guideSlugs) {
    const records = pages.filter(entry => entry.loc === 'https://flex-web.fr/journal/' + slug + '/');
    assert.deepEqual(records.map(row => row.lastmod), [revision], slug);
  }
});
