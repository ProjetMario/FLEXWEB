import assert from 'node:assert/strict';
import test from 'node:test';
import {applyCountryMenus, countryMenuRoutes} from './country-menus.mjs';

const english = '<a href="/en/applications/">English</a>';
const pricing = '<a href="/applications/prix/">Tarifs</a>';
const menu = pricing + english;
const anchor = route => `<a href="${route}">Français</a>`;
function fixture(route, desktop = menu, mobile = menu) {
  return `<!doctype html><html lang="fr"><head><link rel="canonical" href="https://flex-web.fr${route}"></head><body>` +
    `<header class="site-header"><nav class="desktop">${desktop}</nav><details class="menu"><summary>Menu</summary><nav>${mobile}</nav></details></header>` +
    `<main>${english}</main><footer>${pricing}</footer></body></html>`;
}

for (const route of countryMenuRoutes) {
  test(route + ' gets exactly the two links produced by Astro', () => {
    const paired = pricing + anchor(route) + english;
    const complete = fixture(route, paired, paired);
    for (const original of [fixture(route), fixture(route, paired, menu), fixture(route, menu, paired), complete]) {
      assert.equal(applyCountryMenus(original, route), complete);
    }
  });
}

test('requires both recognisable menus and their expected destinations', () => {
  const [ch, be] = countryMenuRoutes;
  assert.throws(() => applyCountryMenus(fixture(be), ch), /Wrong country page/);
  assert.throws(() => applyCountryMenus(fixture(ch).replace('class="desktop"', 'class="new-nav"'), ch), /Expected desktop menu/);
  assert.throws(() => applyCountryMenus(fixture(ch, menu, pricing), ch), /Expected English language link/);
  assert.throws(() => applyCountryMenus(fixture(ch, english + english), ch), /Expected English language link/);
  assert.throws(() => applyCountryMenus(fixture(ch, anchor(be) + english), ch), /Unexpected French destination/);
  assert.throws(() => applyCountryMenus(fixture(ch, anchor(ch) + anchor(ch) + english), ch), /Duplicate French/);
  assert.throws(() => applyCountryMenus(fixture(ch, anchor(ch) + menu), ch), /adjacent/);
  assert.throws(() => applyCountryMenus(fixture(ch, english.replace('/en/applications/', '/en/')), ch), /Unexpected English fallback/);
});

test('leaves other pages byte-for-byte unchanged', () => {
  const html = fixture('/applications/android/');
  assert.equal(applyCountryMenus(html, '/applications/android/'), html);
});
