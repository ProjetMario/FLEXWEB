import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyEnglishLocalEnquiriesDelta} from './english-local-enquiries-release.mjs';
import {edgeFolder, sha256} from '../redesign/contact/delta.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {sha, site} from '../scripts/baseline.mjs';

const beforeBundle = Buffer.from('published bundle');
const afterBundle = Buffer.from('reviewed bundle');
const previousEdge = sha256(beforeBundle);
const edge = sha256(afterBundle);
const manifest = edgeFolder + 'manifest.json';
const previous = edgeFolder + previousEdge + '.eszip';
const added = edgeFolder + edge + '.eszip';
const source = {
  '/index.html':sha('protected homepage'), '/demarrer/index.html':sha('protected quote'),
  '/sitemap.xml':sha('sitemap'), [previous]:sha(beforeBundle), [manifest]:sha('old manifest'),
};
const expected = {...source, [manifest]:sha('new manifest'), [added]:sha(afterBundle)};
const receipt = {
  site, base:'a'.repeat(24), previousEdge, edge, sources:sha256(Buffer.from('source graph')),
  before:digestOf(source), after:digestOf(expected),
  changes:{[manifest]:{from:source[manifest],to:expected[manifest]}, [added]:{from:null,to:expected[added]}},
};

test('a release reuses every existing public file, function asset and archived bundle', () => {
  assert.deepEqual(applyEnglishLocalEnquiriesDelta(source, receipt), expected);
  assert.equal(Object.keys(expected).length, Object.keys(source).length + 1);
});

test('rejects additions or replacements beyond the reviewed bundle and manifest', () => {
  for (const path of ['/index.html','/demarrer/index.html','/sitemap.xml','/new.js',previous]) {
    const to = sha('unexpected edit');
    const changes = {...receipt.changes, [path]:{from:source[path] ?? null,to}};
    const alternate = {...receipt, changes, after:digestOf({...expected,[path]:to})};
    assert.throws(() => applyEnglishLocalEnquiriesDelta(source, alternate));
  }
  assert.throws(() => applyEnglishLocalEnquiriesDelta({...source, '/later.html':sha('concurrent deployment')}, receipt));
});

test('subsequent offer updates keep the published English enquiry handler and reject other route changes', async () => {
  const {offerPublicationEdge} = await import('../assistant-offre/release.mjs');
  const {readFile} = await import('node:fs/promises');
  const approved = JSON.parse(await readFile(new URL('./english-local-enquiries-preview.json', import.meta.url)));
  const instructions = (path, method) => ({function:'offer-intake-brief', path, pattern:'^' + path + '/?$', methods:[method], excluded_patterns:[]});
  const manifest = {
    bundles:[{format:'eszip2',asset:approved.previousEdge + '.eszip'}],
    routes:[instructions('/api/automation/intake','POST'), instructions('/demarrer/','GET'), instructions('/demarrer/application/','GET'),
      {function:'public-contact',path:'/*',excluded_patterns:['/images/*']}, {function:'language-country',path:'/api/langue/'}],
  };
  const compiled = {edge:approved.previousEdge, manifest};
  const active = {...manifest, bundles:[{format:'eszip2', asset:approved.edge + '.eszip'}]};
  assert.equal(offerPublicationEdge(active, compiled, {edge:compiled.edge}, approved), approved.edge);
  assert.equal(offerPublicationEdge(manifest, compiled, {edge:compiled.edge}, approved), compiled.edge);
  assert.throws(() => offerPublicationEdge(active, {...compiled, edge:'1'.repeat(64)}, {}, approved));
  assert.throws(() => offerPublicationEdge({...active, routes:active.routes.slice(1)}, compiled, {}, approved));
  const other = {...active, bundles:[{format:'eszip2', asset:'2'.repeat(64) + '.eszip'}]};
  assert.throws(() => offerPublicationEdge(other, compiled, {}, approved));
});
