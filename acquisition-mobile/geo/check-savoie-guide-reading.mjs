import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {chromium} from 'playwright';
import {guideSlugs} from './build-savoie-guides.mjs';
import {readingMarkup} from '../language/markup.mjs';

const target = process.argv[2];
assert.ok(target, 'Pass a local directory with the three compiled guides, or their HTTPS origin');
const local = !target.startsWith('https://');
const origin = local ? 'http://localhost:4321' : new URL(target).origin;

async function articlePhrases(page) {
  return page.evaluate(() => {
    const article = document.querySelector('article');
    const walker = document.createTreeWalker(article, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    const phrases = [document.title];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.nodeType === Node.TEXT_NODE) phrases.push(node.textContent);
      else for (const attr of ['aria-label', 'title', 'alt']) {
        if (node.hasAttribute(attr)) phrases.push(node.getAttribute(attr));
      }
    }
    return phrases.map(s => s.trim().replace(/\s+/gu, ' ')).filter(s => /\p{L}/u.test(s));
  });
}

const browser = await chromium.launch();
try {
  for (const slug of guideSlugs) {
    const path = '/journal/' + slug + '/';
    const group = 'page-' + createHash('sha256').update(path).digest('hex').slice(0, 16);
    const publicRoot = new URL('../../public/', import.meta.url);
    const reviewed = JSON.parse(await readFile(new URL('language-assets/data/fr-en/' + group + '.json', publicRoot)));
    const context = await browser.newContext();
    try {
      await context.addCookies([{name:'fw_reading_language', value:'fr', url:origin}]);
      await context.route('**/*', async route => {
        const {origin:host, pathname} = new URL(route.request().url());
        if (route.request().method() !== 'GET' || host !== origin) return route.abort();
        if (local && pathname === path) {
          const html = await readFile(join(resolve(target), path, 'index.html'), 'utf8');
          return route.fulfill({contentType:'text/html', body:readingMarkup(path, html)});
        }
        if (local && pathname.startsWith('/language-assets/')) {
          const type = pathname.endsWith('.mjs') ? 'text/javascript' : pathname.endsWith('.css') ? 'text/css' : 'application/json';
          return route.fulfill({contentType:type, body:await readFile(new URL(pathname.slice(1), publicRoot))});
        }
        if (local || pathname.startsWith('/api/') || pathname.startsWith('/.netlify/')) return route.abort();
        return route.continue();
      });
      const page = await context.newPage();
      const landed = await page.goto(origin + path);
      assert.equal(landed.status(), 200);
      const french = await articlePhrases(page);
      const expected = french.map(text => {
        assert.ok(Object.hasOwn(reviewed, text), slug + ': English translation missing for ' + text);
        return reviewed[text];
      });
      for (const [lang, phrases] of [['en', expected], ['fr', french]]) {
        await page.locator('[data-fw-language="' + lang + '"]:visible').first().click();
        await page.waitForFunction(value => document.documentElement.lang.split('-')[0] === value, lang);
        assert.equal(page.url(), origin + path);
        assert.deepEqual(await articlePhrases(page), phrases, slug + ' ' + lang);
      }
      console.log(slug + ': ' + french.length + ' rendered text and attribute values checked in English and French');
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
