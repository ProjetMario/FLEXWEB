import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {prepareStaticDelta} from '../redesign/contact/prepare-static-delta.mjs';
import {sha} from '../scripts/baseline.mjs';
import {applyContactDraftDelta, checkContactDraftAsset} from './contact-draft-release.mjs';

export const titlePrefix = 'Langue de lecture des moteurs de recherche — ';
export const receiptFile = new URL('./search-reader-preview.json', import.meta.url);
export const asset = '/language-assets/reader.mjs';
const localAsset = new URL('../../public' + asset, import.meta.url);
// Netlify hashes raw file bytes. These identify the live reader and the
// reviewed one-line change in Git blobs aa7a2c8 and a729aa5 respectively.
const change = {from:'a15b33380d04c1b020f8be1d34fab70bc50393b4', to:'838c0dbd06e2dd377bf4d39211e5f27b2d1003fc'};

export function applySearchReaderDelta(source, receipt) {
  assert.deepEqual(receipt.changes[asset], change, 'Unexpected search reader revision');
  return applyContactDraftDelta(source, receipt);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  assert.ok(['--prepare', '--dry-run'].includes(process.argv[2]), 'Expected --prepare or --dry-run and a production deploy ID');
  await prepareStaticDelta({
    baseId:process.argv[3], dryRun:process.argv[2] === '--dry-run', receiptFile, titlePrefix,
    async compose(readOriginal) {
      const [original, updated] = await Promise.all([readOriginal(asset), readFile(localAsset)]);
      assert.deepEqual({from:sha(original), to:sha(updated)}, change, 'Reader source or target bytes have changed');
      return new Map([[asset, updated]]);
    },
    applyDelta:applySearchReaderDelta, checkPages:checkContactDraftAsset,
  });
}
