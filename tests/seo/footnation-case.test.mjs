import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from 'parse5';
import {parseSitemap} from '../../acquisition-mobile/catalogue/inventory.mjs';
import {evidenceDate, footNationPaths} from '../../acquisition-mobile/src/data/mobile-evidence.mjs';

const preview = process.env.FLEXWEB_TEST_URL || 'http://127.0.0.1:4321';
const site = 'https://flex-web.fr';

function attributes(node, tag) {
  const found = node.tagName === tag ? [Object.fromEntries(node.attrs.map(a => [a.name, a.value]))] : [];
  return found.concat((node.childNodes || []).flatMap(child => attributes(child, tag)));
}

for (const [lang, route] of Object.entries(footNationPaths)) {
  test('Root build serves the ' + lang + ' FootNation study, its screenshots and its quote destination', async () => {
    const response = await fetch(new URL(route, preview), {redirect:'error'});
    assert.equal(response.status, 200);
    const doc = parse(await response.text());
    const links = attributes(doc, 'link');
    const anchors = attributes(doc, 'a');
    assert.equal(attributes(doc, 'h1').length, 1);
    assert.equal(attributes(doc, 'html')[0].lang, lang);
    assert.equal(links.find(link => link.rel === 'canonical')?.href, site + route);
    for (const [locale, path] of Object.entries(footNationPaths)) {
      assert.equal(links.find(link => link.hreflang === locale)?.href, site + path);
    }
    const quote = '/demarrer/?service=application';
    assert.deepEqual(anchors.filter(a => a['data-conversion-event'] === 'quote_click').map(a => a.href), [quote, quote]);
    assert.equal((await fetch(new URL(quote, preview), {method:'HEAD', redirect:'error'})).status, 200);

    const images = attributes(doc, 'img').filter(img => img.width === '423' && img.height === '920');
    assert.equal(images.length, 2);
    assert.equal(attributes(doc, 'meta').find(m => m.property === 'og:image')?.content, site + images[0].src);
    for (const [index, img] of images.entries()) {
      assert.ok(img.alt && anchors.some(a => a.href === img.src), route);
      const jpg = await fetch(new URL(img.src, preview), {redirect:'error'});
      assert.equal(jpg.status, 200);
      const original = new URL('../../acquisition-mobile/public/images/footnation/' + lang + '-iphone-' + (2-index) + '.jpg', import.meta.url);
      assert.deepEqual(Buffer.from(await jpg.arrayBuffer()), await readFile(original));
    }
    const sitemap = lang === 'fr' ? '/sitemaps/principal-1.xml' : '/sitemaps/english-1.xml';
    const xml = await fetch(new URL(sitemap, preview), {redirect:'error'});
    assert.equal(xml.status, 200);
    const entries = parseSitemap(await xml.text()).filter(entry => entry.loc === site + route);
    assert.deepEqual(entries.map(entry => entry.lastmod), [evidenceDate]);
  });
}
