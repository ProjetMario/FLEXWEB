import assert from 'node:assert/strict';
import test from 'node:test';
import {ensureRegionalMetrics, metricAssets} from './regional-mobile-metrics.mjs';
import {regionalMobileRoutes} from './regional-mobile-offers.mjs';
import {applyMetricsDelta} from './regional-mobile-metrics-release.mjs';
import {filePath, sha, site} from '../scripts/baseline.mjs';
import {digestOf} from '../scripts/deploys.mjs';
import {edgeFolder} from '../redesign/contact/delta.mjs';

const tags = Object.keys(metricAssets).filter(p => p.includes('.astro_')).map(p => '<script type="module" src="' + p + '"></script>');
const html = route => '<!doctype html><html lang="fr"><head><link rel="canonical" href="https://flex-web.fr' +
  route + '"></head><body><main><h1>Mon projet</h1></main></body></html>';

test('adds only the existing consented modules, once and only on regional mobile pages', () => {
  for (const route of regionalMobileRoutes) {
    const source = html(route);
    const updated = ensureRegionalMetrics(source, route);
    assert.equal(updated, source.replace('</head>', tags.join('') + '</head>'));
    assert.equal(ensureRegionalMetrics(updated, route), updated);
    assert.equal(ensureRegionalMetrics(source.replace('</head>', tags[0] + '</head>'), route), updated);
    assert.throws(() => ensureRegionalMetrics(updated.replace(tags[1], tags[1] + tags[1]), route));
    assert.throws(() => ensureRegionalMetrics(source.replace('</head>', '<script>trackConversionEvent()</script></head>'), route));
  }
  for (const route of ['/', '/en/', '/demarrer/', '/demarrer/application/', '/contact/', '/en/contact/']) {
    assert.equal(ensureRegionalMetrics(html(route), route), html(route));
  }
});

test('rejects accidental changes to a sitemap, protected page or shared metric dependency', () => {
  const edge = 'a'.repeat(64);
  const paths = regionalMobileRoutes.map(filePath);
  const source = Object.fromEntries([...paths, '/sitemap.xml', '/demarrer/index.html', edgeFolder + 'manifest.json', edgeFolder + edge + '.eszip'].map(p => [p, sha(p)]));
  for (const [asset, hash] of Object.entries(metricAssets)) source[asset.toLowerCase()] = hash;
  const changes = Object.fromEntries(paths.map(p => [p, {from:source[p], to:sha('new' + p)}]));
  const files = {...source, ...Object.fromEntries(paths.map(p => [p, changes[p].to]))};
  const receipt = {site, edge, changes, before:digestOf(source), after:digestOf(files)};
  assert.deepEqual(applyMetricsDelta(source, receipt), files);
  for (const path of ['/sitemap.xml','/demarrer/index.html']) {
    assert.throws(() => applyMetricsDelta(source, {...receipt, changes:{...changes, [path]:{from:source[path],to:sha('new')}}}));
  }
  const changedSource = {...source, [Object.keys(metricAssets)[0].toLowerCase()]:sha('other bundle')};
  assert.throws(() => applyMetricsDelta(changedSource, {...receipt, before:digestOf(changedSource)}));
});
