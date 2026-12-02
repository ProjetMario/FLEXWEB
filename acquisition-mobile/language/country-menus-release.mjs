import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {prepareStaticDelta} from '../redesign/contact/prepare-static-delta.mjs';
import {reviewedPageDelta} from '../redesign/contact/reviewed-page-delta.mjs';
import {applyCountryMenus, countryMenuRoutes} from './country-menus.mjs';

export const titlePrefix = 'Choix de langue des offres Suisse et Belgique — ';
export const receiptFile = new URL('./country-menus-preview.json', import.meta.url);
export const {compose, applyDelta, checkPages} = reviewedPageDelta({
  routes:countryMenuRoutes, transform:applyCountryMenus, titlePrefix,
});

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  assert.ok(process.argv.length === 4 && ['--prepare', '--dry-run'].includes(process.argv[2]));
  await prepareStaticDelta({baseId:process.argv[3], dryRun:process.argv[2] === '--dry-run',
    compose, applyDelta, checkPages, receiptFile, titlePrefix});
}
