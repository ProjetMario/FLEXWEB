import assert from 'node:assert/strict';
import {mkdir, readFile, readdir, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {parseSitemap} from '../catalogue/inventory.mjs';
import {netJSON, parallel, rawFile} from '../catalogue/netlify.mjs';
import {site, sha} from '../scripts/baseline.mjs';
import {buildCommuneSitemapDelta} from './commune-sitemaps.mjs';

const {values} = parseArgs({options:{
  deploy:{type:'string'}, source:{type:'string'}, out:{type:'string'},
}});
assert.ok(Boolean(values.deploy) !== Boolean(values.source) && values.out,
  'Usage: node commune-sitemaps-preview.mjs (--deploy ID | --source DIRECTORY) --out NEW_DIRECTORY');

const destination = resolve(values.out);
if (values.deploy) {
  assert.match(values.deploy, /^[a-f0-9]{24}$/);
  const immutable = await netJSON('/deploys/' + values.deploy);
  assert.equal(immutable.id, values.deploy);
  assert.equal(immutable.site_id, site);
  assert.equal(immutable.state, 'ready');
}
const readSource = path => values.deploy ? rawFile(values.deploy, path) : readFile(join(values.source, path));
const decoder = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true});
const index = await readSource('/sitemap.xml');
const paths = parseSitemap(decoder.decode(index), true).map(entry => new URL(entry.loc).pathname);
assert.ok(paths.length && new Set(paths).size === paths.length, 'Empty index or repeated children');
paths.sort();
const listChildren = async directory => (await readdir(join(directory, 'sitemaps')))
  .filter(name => name.endsWith('.xml')).map(name => '/sitemaps/' + name).sort();
if (values.source) assert.deepEqual(await listChildren(values.source), paths, 'Directory and XML index differ');

const originals = new Map();
await parallel(paths, 6, async path => {
  const bytes = await readSource(path);
  const xml = decoder.decode(bytes);
  assert.ok(Buffer.from(xml).equals(bytes), 'Unexpected encoding: ' + path);
  originals.set(path, xml);
});
const {changes, pairs, counts} = buildCommuneSitemapDelta(originals);
for (const path of changes.keys()) assert.ok(originals.has(path), 'Change outside the existing index: ' + path);

// A receipt is written last and only in a newly-created directory.
await mkdir(destination);
await mkdir(join(destination, 'sitemaps'));
await writeFile(join(destination, 'sitemap.xml'), index, {flag:'wx'});
assert.deepEqual(await readFile(join(destination, 'sitemap.xml')), index);
const children = {};
let urls = 0;
await parallel(paths, 6, async path => {
  const original = originals.get(path);
  const updated = changes.get(path) ?? original;
  const entries = parseSitemap(original);
  if (changes.has(path)) {
    const candidate = parseSitemap(updated);
    assert.equal(candidate.length, entries.length);
    for (const [i, entry] of entries.entries()) {
      const {alternates, ...fields} = candidate[i];
      if (entry.alternates || !alternates) assert.deepEqual(candidate[i], entry);
      else assert.deepEqual(fields, entry);
    }
  }
  const file = join(destination, path);
  await writeFile(file, updated, {flag:'wx'});
  const exported = await readFile(file);
  assert.ok(exported.equals(Buffer.from(updated)), path);
  children[path] = {urls:entries.length, before:sha(Buffer.from(original)), after:sha(exported)};
  urls += entries.length;
});
assert.deepEqual(await listChildren(destination), paths);
const receipt = {
  ...(values.deploy ? {site, deploy:values.deploy} : {source:resolve(values.source)}),
  index:{path:'/sitemap.xml',sha1:sha(index)}, urls, pairs, counts,
  changed:paths.filter(path => changes.has(path)),
  children:Object.fromEntries(paths.map(path => [path, children[path]])),
};
await writeFile(join(destination, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n', {flag:'wx'});
console.log(JSON.stringify({directory:destination, children:paths.length, modified:changes.size, urls, pairs, counts}));
