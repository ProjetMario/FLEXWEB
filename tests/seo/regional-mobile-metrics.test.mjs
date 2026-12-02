import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import test from 'node:test';
import {parse} from 'parse5';
import ts from 'typescript';
import {regionalMobileLocations} from '../../src/data/regional-mobile-locations.mjs';

const origin = 'https://flex-web.fr';
const isReferral = js => js.includes('ai_referral') && js.includes('flexweb-consent-change');
const isClick = js => js.includes('[data-conversion-event]') && js.includes('quote_click');

function pageModules(node, modules = []) {
  if (node.tagName === 'script' && node.attrs.some(a => a.name === 'type' && a.value === 'module')) modules.push(node);
  for (const child of node.childNodes || []) pageModules(child,modules);
  return modules;
}

function localImports(code,url) {
  const script = ts.createSourceFile('module.js',code,ts.ScriptTarget.Latest,false,ts.ScriptKind.JS);
  return script.statements.filter(s=>ts.isImportDeclaration(s) || ts.isExportDeclaration(s))
    .map(s=>s.moduleSpecifier?.text).filter(spec=>spec && /^(?:[./]|https?:)/.test(spec))
    .map(spec=>new URL(spec,url)).filter(asset=>asset.origin===origin);
}

test('each regional mobile offer emits one AI referral listener and one quote click listener',async () => {
  const assets = new Map();
  async function visit(url,modules) {
    if (modules.has(url.href)) return;
    if (!assets.has(url.href)) {
      const code = await readFile(join('dist',url.pathname),'utf8');
      assets.set(url.href,{code,imports:localImports(code,url)});
    }
    const asset = assets.get(url.href);
    modules.set(url.href,asset.code);
    for (const dependency of asset.imports) await visit(dependency,modules);
  }
  for (const slug of Object.keys(regionalMobileLocations)) {
    const route = '/creation-application-mobile-' + slug + '/';
    const html = await readFile(join('dist',route,'index.html'),'utf8');
    const page = new URL(route,origin), modules = new Map(), entryPoints = new Set();
    for (const script of pageModules(parse(html))) {
      const src = script.attrs.find(a=>a.name==='src')?.value;
      if (!src) {
        const code = script.childNodes.map(n=>n.value).join('');
        modules.set(Symbol(),code);
        for (const dependency of localImports(code,page)) await visit(dependency,modules);
        continue;
      }
      const url = new URL(src,page);
      if (url.origin !== origin) continue;
      const closure = new Map();
      await visit(url,closure);
      if ([...closure.values()].some(code=>isClick(code) || isReferral(code))) {
        assert.ok(!entryPoints.has(url.href),route+' repeats the measurement script '+url.pathname);
      }
      entryPoints.add(url.href);
      for (const [file,code] of closure) modules.set(file,code);
    }
    // A module imported by two entries runs once. Keep inline entry points distinct.
    const code = [...modules.values()];
    assert.equal(code.filter(isReferral).length,1,route+' AI acquisition');
    assert.equal(code.filter(isClick).length,1,route+' conversion clicks');
  }
});
