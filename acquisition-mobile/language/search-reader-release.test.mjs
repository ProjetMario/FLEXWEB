import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {edgeFolder} from '../redesign/contact/delta.mjs';
import {sha, site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {applySearchReaderDelta, asset} from './search-reader-release.mjs';

test('only the additional search agents may differ from the previously published reader', async () => {
  const updated = await readFile(new URL('../../public' + asset, import.meta.url), 'utf8');
  const added = String.raw`|\b(?:MistralAI-(?:Index|User)|Google-GeminiNotebook|meta-(?:webindexer|externalfetcher)|YouBot)\b`;
  const tail = added + '/i.test(navigator.userAgent)';
  assert.equal(updated.split(tail).length, 2);
  const original = updated.replace(tail, '/i.test(navigator.userAgent)');
  const from = sha(original), to = sha(updated), edge = 'a'.repeat(64);
  const source = {[asset]:from, [edgeFolder+'manifest.json']:'manifest', [edgeFolder+edge+'.eszip']:'bundle', '/index.html':'home'};
  const output = {...source, [asset]:to};
  const receipt = {site, base:'b'.repeat(24), edge, before:digestOf(source), after:digestOf(output), changes:{[asset]:{from,to}}};
  assert.deepEqual(applySearchReaderDelta(source, receipt), output);
  // Even an internally consistent receipt must reject arbitrary changes to
  // either the previous reader (concurrent release) or the new reader.
  for (const [oldHash,newHash] of [[sha(original+'\n'),to],[from,sha(updated+'\n')]]) {
    const otherSource = {...source,[asset]:oldHash};
    const other = { ...receipt, before:digestOf(otherSource), after:digestOf({...otherSource,[asset]:newHash}), changes:{[asset]:{from:oldHash,to:newHash}} };
    assert.throws(() => applySearchReaderDelta(otherSource, other), /Unexpected search reader revision/);
  }
  const extra = structuredClone(receipt);
  extra.changes['/index.html'] = {from:source['/index.html'],to:sha('autre accueil')};
  extra.after = digestOf({...output,'/index.html':extra.changes['/index.html'].to});
  assert.throws(() => applySearchReaderDelta(source, extra), /Only the existing language reader may change/);
});
