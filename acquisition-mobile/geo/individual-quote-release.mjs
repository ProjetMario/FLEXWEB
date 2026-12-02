import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {buildAssistantEdge} from '../assistant-offre/release.mjs';
import {applyRegionalDelta, buildRegionalEdge, checkRegionalPages, prepareRegionalDelta, regionalSourceDigest} from './english-local-enquiries-release.mjs';
import {applyIndividualQuote} from './individual-quote.mjs';
import {individualQuoteDictionaryPath, applyIndividualQuoteEnglishDictionary} from './individual-quote-reading.mjs';

export const titlePrefix = 'Devis des sites personnels en France et en Suisse — ';
export const receiptFile = new URL('./individual-quote-preview.json', import.meta.url);

const config = {
  titlePrefix, receiptFile,
  extraSources:['acquisition-mobile/geo/individual-quote-edge.mjs','acquisition-mobile/geo/individual-quote.mjs','acquisition-mobile/geo/individual-quote-copy.mjs'],
  extraPaths:[individualQuoteDictionaryPath],
  async buildPrevious() {
    const previousReceipt = JSON.parse(await readFile(new URL('./english-local-enquiries-preview.json', import.meta.url)));
    assert.equal(await regionalSourceDigest(), previousReceipt.sources, 'Existing English enquiry sources changed');
    const assistant = await buildAssistantEdge();
    assert.equal(assistant.edge, previousReceipt.previousEdge);
    const previous = await buildRegionalEdge(assistant.manifest);
    assert.equal(previous.edge, previousReceipt.edge, 'English enquiry handler must reproduce the published bytes');
    return previous;
  },
  updateAsset(path, original) {
    assert.equal(path, individualQuoteDictionaryPath);
    return Buffer.from(applyIndividualQuoteEnglishDictionary(original.toString('utf8')));
  },
  async verify(host, baseId) {
    const base = 'https://' + baseId + '--flex-webb.netlify.app';
    const routes = ['paris-fr-75056','geneve-ch-6621','zurich-ch-261','lugano-ch-5192']
      .map(slug => '/projets-sites/particuliers/' + slug + '/');
    routes.push('/projets-sites/suisse/fr/particuliers/zurich-ch-261/', '/projets-sites/suisse/de/particuliers/geneve-ch-6621/', '/projets-sites/suisse/it/particuliers/zurich-ch-261/');
    const controls = ['/projets-sites/entreprises/paris-fr-75056/', '/en/locations/websites/saint-pierre-97416/'];
    async function read(origin, path) {
      const r = await fetch(origin + path,{redirect:'error',signal:AbortSignal.timeout(30000)});
      assert.equal(r.status, 200, path);
      assert.match(r.headers.get('content-type') || '', /^text\/html\b/i, path);
      return r.text();
    }
    const main = (html, path) => {
      const matches = html.match(/<main\b[^>]*>[\s\S]*?<\/main>/gi) ?? [];
      assert.equal(matches.length, 1, path);
      return matches[0];
    };
    for (const path of [...routes, ...controls]) {
      const [old, actual] = await Promise.all([read(base,path), read(host,path)]);
      const expected = applyIndividualQuote(path,old);
      assert.equal(expected !== old, routes.includes(path), path);
      assert.equal(main(actual,path), main(expected,path), path);
      for (const name of [/<link rel="canonical"[^>]+>/g, /<meta name="robots"[^>]+>/g]) {
        assert.deepEqual(actual.match(name), old.match(name), path);
      }
    }
  },
};

export function applyIndividualQuoteDelta(source, receipt) {
  return applyRegionalDelta(source, receipt, config.extraPaths);
}
export function checkIndividualQuotePages(host, files, receipt) {
  return checkRegionalPages(host, files, receipt, config);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  assert.ok(process.argv.length === 4 && ['--dry-run','--prepare'].includes(process.argv[2]));
  await prepareRegionalDelta(process.argv[3], process.argv[2] === '--dry-run', config);
}
