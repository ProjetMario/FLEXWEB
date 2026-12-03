import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {rawFile} from '../catalogue/netlify.mjs';
import {quoteDictionaryPath, quotePanelDictionary, quotePanelRoutes} from '../language/quote-panel-reading.mjs';
import {edgeFolder, readSite, sha256} from '../redesign/contact/delta.mjs';
import {prepareStaticDelta} from '../redesign/contact/prepare-static-delta.mjs';
import {filePath, sha, site} from './baseline.mjs';
import {digestOf} from './deploys.mjs';

export const titlePrefix = 'Offres des formulaires de devis — ';
export const receiptFile = new URL('./quote-panels-preview.json', import.meta.url);
const formFiles = quotePanelRoutes.map(filePath);
const existingPaths = [...formFiles, ...quotePanelRoutes.map(quoteDictionaryPath)];
const assetPattern = /^\/_astro\/(startproject|startapplication|quoteoffers)\.([a-f0-9]{16})\.(js|css)$/;
const assetNames = ['quoteoffers.css', 'quoteoffers.js', 'startapplication.js', 'startproject.js'];

export async function compose(readOriginal) {
  const {applyQuotePanel} = await import('./quote.mjs');
  // Netlify stores lowercase paths for the original, case-preserving Astro module names.
  const read = path => readOriginal(path.toLowerCase());
  const blobs = new Map();
  for (const route of quotePanelRoutes) {
    const path = filePath(route);
    const updated = await applyQuotePanel(path, String(await read(path)), read);
    assert.ok(updated.has(path));
    const dictionary = await quotePanelDictionary(route, read);
    for (const [name, bytes] of [...updated, dictionary]) {
      const lower = name.toLowerCase();
      if (blobs.has(lower)) assert.ok(blobs.get(lower).equals(bytes), 'Conflicting shared asset ' + name);
      if (lower.startsWith('/_astro/')) {
        assert.equal(lower.match(assetPattern)?.[2], sha256(bytes).slice(0, 16), name);
      }
      blobs.set(lower, bytes);
    }
  }
  return blobs;
}

export function applyDelta(source, receipt) {
  assert.equal(receipt.site, site);
  assert.match(receipt.base, /^[a-f0-9]{24}$/);
  assert.match(receipt.edge, /^[a-f0-9]{64}$/);
  assert.ok(source[edgeFolder + 'manifest.json'] && source[edgeFolder + receipt.edge + '.eszip']);
  assert.equal(digestOf(source), receipt.before);
  const changes = Object.entries(receipt.changes);
  const replacements = changes.filter(([path]) => existingPaths.includes(path));
  assert.deepEqual(replacements.map(([path]) => path).sort(), [...existingPaths].sort());
  const addedAssets = [];
  const files = {...source};
  for (const [path, {from, to}] of changes) {
    if (existingPaths.includes(path)) {
      assert.match(from, /^[a-f0-9]{40}$/, path);
      assert.equal(source[path], from, path);
    } else {
      const match = path.match(assetPattern);
      assert.ok(match, 'Unrelated asset: ' + path);
      addedAssets.push(`${match[1]}.${match[3]}`);
      assert.equal(source[path], undefined, path);
      assert.equal(from ?? null, null, path);
    }
    assert.match(to, /^[a-f0-9]{40}$/, path);
    assert.notEqual(from, to, path);
    files[path] = to;
  }
  assert.deepEqual(addedAssets.sort(), assetNames);
  assert.equal(digestOf(files), receipt.after);
  return files;
}

export async function checkPages(host, files, receipt) {
  const production = host === 'https://flex-web.fr';
  assert.ok(production || host === `https://${receipt.preview}--flex-webb.netlify.app`);
  const deploy = production ? (await readSite()).published_deploy : {id:receipt.preview};
  if (production) assert.equal(deploy.title, titlePrefix + receipt.after);
  const expected = await compose(path => rawFile(receipt.base, path));
  assert.deepEqual([...expected.keys()].sort(), Object.keys(receipt.changes).sort());
  await Promise.all([...expected].map(async ([path, bytes]) => {
    assert.equal(sha(bytes), files[path], path);
    assert.ok(bytes.equals(await rawFile(deploy.id, path)), 'Unexpected deployed file ' + path);
    const response = await fetch(host + path.replace(/index\.html$/, ''), {redirect:'error', signal:AbortSignal.timeout(45000)});
    assert.equal(response.status, 200, path);
    if (formFiles.includes(path)) {
      const html = await response.text();
      const moduleUrl = bytes.toString().match(/component-url="(\/_astro\/Start(?:Application|Project)\.[a-f0-9]{16}\.js)"/);
      assert.ok(moduleUrl && html.includes(moduleUrl[0]), 'Wrong public form runtime: ' + path);
    } else {
      assert.equal(sha(Buffer.from(await response.arrayBuffer())), files[path], path);
    }
  }));
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  assert.ok(process.argv.length === 4 && ['--prepare', '--dry-run'].includes(process.argv[2]));
  await prepareStaticDelta({baseId:process.argv[3], dryRun:process.argv[2] === '--dry-run',
    compose, applyDelta, checkPages, receiptFile, titlePrefix});
}
