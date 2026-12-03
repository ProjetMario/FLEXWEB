import assert from 'node:assert/strict';
import {writeFile, rename} from 'node:fs/promises';
import {filesOf, netJSON, rawFile} from '../../catalogue/netlify.mjs';
import {sha, site} from '../../scripts/baseline.mjs';
import {assertFunctions, digestOf} from '../../scripts/deploys.mjs';
import {checkReceiver, deployDelta, edgeFolder, project, readSite, sha256} from './delta.mjs';

const manifestPath = edgeFolder + 'manifest.json';

export async function prepareStaticDelta({baseId, dryRun, compose, applyDelta, checkPages, receiptFile, titlePrefix}) {
  assert.match(baseId, /^[a-f0-9]{24}$/, 'Pass the active production deploy ID');
  const active = (await readSite()).published_deploy;
  assert.equal(active.id, baseId);
  assert.ok(active.locked);
  const base = await netJSON('/deploys/' + baseId);
  assert.equal(base.site_id, site);
  assert.ok(base.context === 'production' && base.state === 'ready' && base.edge_functions_present);
  const source = await filesOf(baseId);
  const readOriginal = async path => {
    const bytes = await rawFile(baseId, path);
    assert.equal(sha(bytes), source[path], path);
    return bytes;
  };
  const manifest = JSON.parse(await readOriginal(manifestPath));
  assert.equal(manifest.bundles.length, 1);
  const [{asset, format}] = manifest.bundles;
  assert.equal(format, 'eszip2');
  assert.match(asset, /^[a-f0-9]{64}\.eszip$/);
  const edge = asset.slice(0, -6);
  const edgePath = edgeFolder + asset;
  const edgeBytes = await readOriginal(edgePath);
  assert.equal(sha256(edgeBytes), edge);
  const blobs = await compose(readOriginal, source);
  const changes = Object.fromEntries([...blobs].map(([path, bytes]) => [path, {from: source[path], to: sha(bytes)}]));
  const output = {...source, ...Object.fromEntries(Object.entries(changes).map(([path, c]) => [path, c.to]))};
  const receipt = {site, base: baseId, edge, before: digestOf(source), after: digestOf(output), changes};
  const files = applyDelta(source, receipt);
  console.log(Object.keys(files).length, 'fichiers vérifiés. Chemins modifiés', Object.keys(changes));
  if (dryRun) return;
  await checkReceiver();
  assert.equal((await readSite()).published_deploy.id, baseId);
  const recent = await netJSON(project + '/deploys?per_page=50');
  const existing = recent.find(d => d.context === 'deploy-preview' && d.state === 'ready' && d.title === titlePrefix + receipt.after);
  const getBytes = path => {
    if (path === edgePath) return edgeBytes;
    assert.ok(blobs.has(path), 'Unexpected upload: ' + path);
    return blobs.get(path);
  };
  const draft = existing ? await netJSON('/deploys/' + existing.id) : await deployDelta({
    base, receipt, files, draft: true, baseHasEdge: true, getBytes, titlePrefix,
  });
  assert.equal(draft.site_id, site);
  assert.equal(draft.context, 'deploy-preview');
  assert.equal(draft.state, 'ready');
  assertFunctions(base, draft);
  const routing = d => d.summary.messages.filter(m => /redirect rules|header rule/i.test(m.title)).map(m => [m.title,m.type]).sort();
  assert.deepEqual(routing(draft), routing(base));
  assert.equal(digestOf(await filesOf(draft.id)), receipt.after);
  assert.equal(sha256(await rawFile(draft.id, edgePath)), edge);
  receipt.preview = draft.id;
  const host = 'https://' + draft.id + '--flex-webb.netlify.app';
  await checkPages(host, files, receipt);
  await checkReceiver();
  assert.equal((await readSite()).published_deploy.id, baseId);
  const temp = new URL(receiptFile.href + '.' + process.pid + '.tmp');
  await writeFile(temp, JSON.stringify(receipt, null, 2) + '\n');
  await rename(temp, receiptFile);
  console.log('Aperçu vérifié', host);
}
