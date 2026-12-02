import assert from 'node:assert/strict';
import test from 'node:test';
import {applyDelta} from './cited-website-release.mjs';
import {citedWebsiteRoutes, websiteNavigationAssetPath, websiteNavigationSourcePath} from './cited-website-quotes.mjs';
import {filePath, sha, site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {edgeFolder} from '../redesign/contact/delta.mjs';

test('la publication conserve les autres communes, les formulaires et la navigation partagée', () => {
  const edge = 'd'.repeat(64);
  const routes = citedWebsiteRoutes.map(filePath);
  const child = '/sitemaps/territoires-1.xml';
  const shared = [websiteNavigationSourcePath, '/demarrer/index.html', '/sitemap.xml',
    '/creation-site-internet-annecy/index.html', edgeFolder + 'manifest.json', edgeFolder + edge + '.eszip'];
  const source = Object.fromEntries([...routes, child, ...shared].map(path => [path, sha(Buffer.from(path))]));
  const makeReceipt = paths => {
    const changes = Object.fromEntries(paths.map(path => [path, {from:source[path], to:sha(Buffer.from('after ' + path))}]));
    const files = {...source, ...Object.fromEntries(paths.map(path => [path, changes[path].to]))};
    return {site, edge, changes, before:digestOf(source), after:digestOf(files)};
  };
  const expected = [...routes, child, websiteNavigationAssetPath];
  for (const paths of [expected, [...expected, '/sitemap.xml']]) {
    const receipt = makeReceipt(paths);
    const files = applyDelta(source, receipt);
    assert.equal(files[websiteNavigationSourcePath], source[websiteNavigationSourcePath]);
    assert.equal(files['/demarrer/index.html'], source['/demarrer/index.html']);
    assert.equal(files[websiteNavigationAssetPath], receipt.changes[websiteNavigationAssetPath].to);
    assert.equal(Object.keys(files).length, Object.keys(source).length + 1);
  }
  assert.throws(() => applyDelta(source, makeReceipt(expected.slice(1))));
  for (const path of shared.filter(path => path !== '/sitemap.xml')) {
    assert.throws(() => applyDelta(source, makeReceipt([...expected, path])));
  }
  assert.throws(() => applyDelta({...source, '/concurrent.html':source[child]}, makeReceipt(expected)));
});
