import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, mkdir, writeFile, readFile, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'astro';
import {websiteSupportEn, websiteSupportFr, websiteSupportRoutes, websiteSupportDate} from '../../src/data/geo/website-support.mjs';
import {applyWebsiteSupport} from './website-support.mjs';

const root = fileURLToPath(new URL('../..',import.meta.url));
test('the four native Astro pages and archived documents agree on the independent options', async () => {
  const parent = join(root,'.cms');
  await mkdir(parent,{recursive:true});
  const project = await mkdtemp(join(parent,'website-support-'));
  try {
    for (const route of websiteSupportRoutes) {
      const dir = join(project,'src/pages',route);
      await mkdir(dir,{recursive:true});
      await writeFile(join(dir,'index.astro'), `---
import GeoPage from '/src/components/geo/GeoPage.astro';
import { acquisitionPages } from '/src/data/geo/acquisition-pages';
import { englishPages } from '/src/data/geo/pages';
import { frenchWebAppGuides } from '/src/data/geo/web-app-pages';
const page = [...acquisitionPages,...englishPages,...frenchWebAppGuides].find(page => page.path === '${route}');
---
<GeoPage page={page} />`);
    }
    await build({root, srcDir:join(project,'src'), outDir:join(project,'dist'), publicDir:join(project,'empty-public'),
      cacheDir:join(project,'cache'), logLevel:'error'});
    for (const route of websiteSupportRoutes) {
      const html = await readFile(join(project,'dist',route,'index.html'),'utf8');
      const en = route.startsWith('/en/');
      const copy = en ? websiteSupportEn : websiteSupportFr;
      assert.equal(html.split(copy.faq).length-1,2,'A visible answer and its JSON-LD counterpart: '+route);
      assert.match(copy.faq, en ? /€49.+CRM, automation and SEO support at €99/ : /49\s€.+CRM, des automatisations et du référencement à 99\s€/);
      assert.match(copy.faq,en ? /both options or neither/ : /les deux options ou aucune/);
      assert.equal(applyWebsiteSupport(html,route),html,'Applying the archive overlay to a current build is a no-op: '+route);
      const older = html.replaceAll(copy.faq,'Previous answer.').replaceAll(websiteSupportDate,'2026-11-03')
        .replaceAll(en ? '2 December 2026' : '2 décembre 2026',en ? '3 November 2026' : '3 novembre 2026');
      assert.equal(applyWebsiteSupport(older,route),html,'Bring the older document up to the exact native output');
      assert.throws(() => applyWebsiteSupport(html.replace(copy.faq,'Incorrect FAQ.'),route),/FAQ visible and structured/);
    }
    assert.equal(applyWebsiteSupport('untouched home','/'),'untouched home');
  } finally {
    await rm(project,{recursive:true,force:true});
  }
});
