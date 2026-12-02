import assert from 'node:assert/strict';
import {mkdir, mkdtemp, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {config as contactRule} from '../../netlify/edge-functions/public-contact.js';
import {config as countryRule} from '../../netlify/edge-functions/language-country.js';
import {config as intakeRule} from '../../netlify/edge-functions/offer-intake-brief.js';
import {buildAssistantEdge} from '../assistant-offre/release.mjs';
import {protectedResponses} from '../assistant-offre/check.mjs';
import {filesOf, netJSON, rawFile} from '../catalogue/netlify.mjs';
import {buildEdge} from '../redesign/contact/bundle.mjs';
import {checkReceiver, deployDelta, edgeFolder, project, readSite, sha256} from '../redesign/contact/delta.mjs';
import {sha, site} from '../scripts/baseline.mjs';
import {assertFunctions, digestOf} from '../scripts/deploys.mjs';
import {applyEnglishLocalEnquiries} from './english-local-enquiries.mjs';

export const receiptFile = new URL('./english-local-enquiries-preview.json', import.meta.url);
export const titlePrefix = 'Demandes de devis locales en anglais — ';
const origin = 'https://flex-web.fr';
const root = fileURLToPath(new URL('../../', import.meta.url));
const manifestPath = edgeFolder + 'manifest.json';
const deployId = /^[a-f0-9]{24}$/;
const sha1 = /^[a-f0-9]{40}$/;
const sha256Hex = /^[a-f0-9]{64}$/;
const handlers = ['public-contact', 'language-country', 'offer-intake-brief'];
const sources = [
  ...handlers.map(name => 'netlify/edge-functions/' + name + '.js'),
  'acquisition-mobile/geo/english-local-contact-edge.mjs', 'acquisition-mobile/geo/english-local-enquiries.mjs',
  'src/data/geo/english-local-enquiries.mjs', 'acquisition-mobile/redesign/contact/edge/public-contact.js',
  'acquisition-mobile/redesign/contact/edge/language-country.js', 'acquisition-mobile/language/markup.mjs',
  'acquisition-mobile/language/policy.mjs', 'acquisition-mobile/assistant-offre/brief.mjs', 'scripts/contact/public-contact.mjs',
];
const immutableHost = id => 'https://' + id + '--flex-webb.netlify.app';
const bundlePath = id => edgeFolder + id + '.eszip';

function sameRouting(oldManifest, newManifest, edge) {
  assert.deepEqual(oldManifest.bundles.length, 1);
  assert.equal(oldManifest.bundles[0].format, 'eszip2');
  const expected = {...oldManifest, bundles:[{...oldManifest.bundles[0], asset:edge + '.eszip'}]};
  assert.deepEqual(newManifest, expected, 'Existing routes, exclusions, methods, layers and runtime must be identical');
}

// Keep the November/December English release reproducible after another
// regional feature becomes the active public-contact entry.
const contactEntry = 'netlify/edge-functions/public-contact.js';
async function sourceBytes(path, useIndividual) {
  const bytes = await readFile(join(root, path));
  if (useIndividual || path !== contactEntry) return bytes;
  return Buffer.from(bytes.toString().replace('/geo/individual-quote-edge.mjs', '/geo/english-local-contact-edge.mjs'));
}
export async function regionalSourceDigest(extraSources = []) {
  const entries = await Promise.all([...sources, ...extraSources].map(async path => [path, sha256(await sourceBytes(path, extraSources.length > 0))]));
  return sha256(Buffer.from(JSON.stringify(entries)));
}

// The deployed intake is POST-only on the API and GET-only on the two forms.
export async function buildRegionalEdge(oldManifest, extraSources = []) {
  const declarations = oldManifest.routes.map(route => {
    const name = route.function;
    if (name === 'public-contact') return {function:name, ...contactRule};
    if (name === 'language-country') return {function:name, ...countryRule};
    assert.equal(name, 'offer-intake-brief');
    assert.ok(intakeRule.path.includes(route.path) && route.methods.length === 1 && intakeRule.method.includes(route.methods[0]));
    return {function:name, path:route.path, method:route.methods[0]};
  });
  const dir = await mkdtemp(join(tmpdir(), 'flexweb-local-enquiries-'));
  try {
    for (const path of [...sources, ...extraSources]) {
      await mkdir(dirname(join(dir, path)), {recursive:true});
      await writeFile(join(dir, path), await sourceBytes(path, extraSources.length > 0));
    }
    const sourceDirectory = join(dir, 'acquisition-mobile/redesign/local-enquiries/edge');
    const outputDirectory = join(dir, 'bundle');
    await mkdir(sourceDirectory, {recursive:true});
    for (const name of handlers) {
      // Only export the handler. Declarations above retain the deployed routing.
      await writeFile(join(sourceDirectory, name + '.js'),
        "export {default} from '../../../../netlify/edge-functions/" + name + ".js';\n");
    }
    const manifest = await buildEdge(declarations, {sourceDirectory, outputDirectory});
    const manifestBytes = await readFile(join(outputDirectory, 'manifest.json'));
    assert.deepEqual(JSON.parse(manifestBytes), manifest);
    const asset = manifest.bundles[0].asset;
    assert.match(asset, /^[a-f0-9]{64}\.eszip$/);
    const bytes = await readFile(join(outputDirectory, asset));
    const edge = sha256(bytes);
    sameRouting(oldManifest, manifest, edge);
    return {edge, bytes, manifestBytes, manifest};
  } finally {
    await rm(dir, {recursive:true, force:true});
  }
}

export function applyRegionalDelta(source, receipt, extraPaths = []) {
  assert.equal(receipt.site, site);
  assert.match(receipt.base, deployId);
  assert.match(receipt.edge, sha256Hex);
  assert.match(receipt.previousEdge, sha256Hex);
  assert.match(receipt.sources, sha256Hex);
  assert.notEqual(receipt.edge, receipt.previousEdge);
  assert.equal(digestOf(source), receipt.before);
  const added = bundlePath(receipt.edge);
  assert.match(source[bundlePath(receipt.previousEdge)], sha1);
  assert.match(source[manifestPath], sha1);
  assert.ok(!Object.hasOwn(source, added), 'Candidate bundle already exists on the base');
  assert.deepEqual(Object.keys(receipt.changes).sort(), [added, manifestPath, ...extraPaths].sort());
  for (const path of extraPaths) assert.match(source[path], sha1, path);
  const files = {...source};
  for (const [path, {from, to}] of Object.entries(receipt.changes)) {
    assert.equal(from, source[path] ?? null, path);
    assert.match(to, sha1);
    assert.notEqual(from, to, path);
    files[path] = to;
  }
  assert.equal(digestOf(files), receipt.after);
  return files;
}

export function applyEnglishLocalEnquiriesDelta(source, receipt) {
  return applyRegionalDelta(source, receipt);
}

async function verifyServedGuides(host, baseId) {
  await Promise.all(['websites','ai-automation','applications','crm'].map(async family => {
    const path = '/en/locations/' + family + '/saint-pierre-97416/';
    const read = async url => {
      const r = await fetch(url + path, {redirect:'error', signal:AbortSignal.timeout(30000)});
      assert.equal(r.status, 200, path);
      assert.match(r.headers.get('content-type') || '', /^text\/html\b/i);
      return r.text();
    };
    const [old, actual] = await Promise.all([read(immutableHost(baseId)), read(host)]);
    const expected = applyEnglishLocalEnquiries(path, old);
    assert.notEqual(expected, old, 'Unrecognised base guide: ' + path);
    // Netlify injects different head snippets in production and draft contexts.
    const main = html => {
      const matches = html.match(/<main\b[^>]*>[\s\S]*?<\/main>/gi) ?? [];
      assert.equal(matches.length, 1, path);
      return matches[0];
    };
    assert.equal(main(actual), main(expected), path);
    assert.ok(actual.includes('<link rel="canonical" href="' + origin + path + '">'), path);
  }));
}

const englishRelease = {
  titlePrefix, receiptFile, extraSources:[], extraPaths:[], verify:verifyServedGuides,
  buildPrevious:() => buildAssistantEdge(),
};

export async function checkRegionalPages(host, files, receipt, config) {
  assert.match(receipt.preview, deployId);
  let id = receipt.preview;
  if (host === origin) {
    const active = (await readSite()).published_deploy;
    assert.equal(active.title, config.titlePrefix + receipt.after);
    id = active.id;
  } else assert.equal(host, immutableHost(id));
  assert.equal(await regionalSourceDigest(config.extraSources), receipt.sources, 'Reviewed Edge source graph changed');
  const [base, candidate, oldManifest, newManifest, oldBytes, newBytes] = await Promise.all([
    netJSON('/deploys/' + receipt.base), netJSON('/deploys/' + id), rawFile(receipt.base, manifestPath),
    rawFile(id, manifestPath), rawFile(receipt.base, bundlePath(receipt.previousEdge)), rawFile(id, bundlePath(receipt.edge)),
  ]);
  assert.equal(base.site_id, site);
  assert.equal(base.context, 'production');
  assert.equal(candidate.site_id, site);
  assert.equal(candidate.context, host === origin ? 'production' : 'deploy-preview');
  assert.equal(candidate.state, 'ready');
  assert.equal(candidate.title, config.titlePrefix + receipt.after);
  assertFunctions(base, candidate);
  const routing = d => d.summary.messages.filter(m => /redirect rules|header rule/i.test(m.title)).map(m => [m.title, m.type]).sort();
  assert.deepEqual(routing(candidate), routing(base));
  assert.equal(sha256(oldBytes), receipt.previousEdge);
  assert.equal(sha256(newBytes), receipt.edge);
  assert.equal(sha(oldManifest), receipt.changes[manifestPath].from);
  assert.equal(sha(newManifest), files[manifestPath]);
  assert.equal(sha(newBytes), files[bundlePath(receipt.edge)]);
  const original = JSON.parse(oldManifest);
  assert.equal(original.bundles[0].asset, receipt.previousEdge + '.eszip');
  sameRouting(original, JSON.parse(newManifest), receipt.edge);
  assert.equal(digestOf(await filesOf(id)), receipt.after, 'Another file changed on Netlify');
  await config.verify(host, receipt.base);
  for (const path of config.extraPaths) {
    const original = await rawFile(receipt.base, path);
    assert.equal(sha(original), receipt.changes[path].from, path);
    const expected = await config.updateAsset(path, original);
    assert.equal(sha(expected), files[path], path);
    const served = await fetch(host + path, {redirect:'error', signal:AbortSignal.timeout(30000)});
    assert.equal(served.status, 200, path);
    assert.deepEqual(Buffer.from(await served.arrayBuffer()), expected, path);
  }
  if (host !== origin) {
    // Netlify injects context-specific form assets. Compare two real previews.
    const reference = JSON.parse(await readFile(new URL('./offer-alternates-preview.json', import.meta.url))).preview;
    assert.match(reference, deployId);
    const [expected, served] = await Promise.all([protectedResponses(immutableHost(reference)), protectedResponses(host)]);
    assert.deepEqual(served, expected, 'Homepage, contact or quote responses changed on the preview');
  }
}

export async function checkEnglishLocalEnquiriesPages(host, files, receipt) {
  return checkRegionalPages(host, files, receipt, englishRelease);
}

export async function prepareRegionalDelta(baseId, dryRun, config) {
  const {titlePrefix,receiptFile,extraSources,extraPaths} = config;
  assert.match(baseId, deployId);
  const active = (await readSite()).published_deploy;
  assert.equal(active.id, baseId);
  assert.ok(active.locked);
  const base = await netJSON('/deploys/' + baseId);
  assert.equal(base.site_id, site);
  assert.ok(base.context === 'production' && base.state === 'ready' && base.edge_functions_present);
  const reviewedSources = await regionalSourceDigest(extraSources);
  const [source, oldManifest, previous] = await Promise.all([filesOf(baseId), rawFile(baseId, manifestPath), config.buildPrevious()]);
  const previousEdge = previous.edge;
  assert.equal(sha(oldManifest), source[manifestPath]);
  assert.deepEqual(JSON.parse(oldManifest), previous.manifest, 'Unknown active Edge configuration');
  const oldBytes = await rawFile(baseId, bundlePath(previousEdge));
  assert.equal(sha(oldBytes), source[bundlePath(previousEdge)]);
  assert.ok(previous.bytes.equals(oldBytes), 'Active bundle differs from its original sources');
  const built = await buildRegionalEdge(previous.manifest, extraSources);
  assert.equal(await regionalSourceDigest(extraSources), reviewedSources, 'Edge sources changed during compilation');
  const blobs = new Map([[manifestPath, built.manifestBytes], [bundlePath(built.edge), built.bytes]]);
  for (const path of extraPaths) {
    const original = await rawFile(baseId, path);
    assert.equal(sha(original), source[path], path);
    const updated = await config.updateAsset(path,original);
    assert.ok(!original.equals(updated), 'Asset already current: ' + path);
    blobs.set(path, updated);
  }
  const changes = Object.fromEntries([...blobs].map(([p, b]) => [p, {from:source[p] ?? null, to:sha(b)}]));
  const output = {...source, ...Object.fromEntries(Object.entries(changes).map(([p, c]) => [p, c.to]))};
  const receipt = {site, base:baseId, previousEdge, edge:built.edge, sources:reviewedSources,
    changes, before:digestOf(source), after:digestOf(output)};
  const files = applyRegionalDelta(source, receipt, extraPaths);
  console.log(Object.keys(source).length, 'fichiers du déploiement vérifiés. Seuls changements', Object.keys(changes), receipt.after);
  if (dryRun) return;
  await checkReceiver();
  const recent = await netJSON(project + '/deploys?per_page=50');
  const existing = recent.find(d => d.context === 'deploy-preview' && d.title === titlePrefix + receipt.after && d.state === 'ready');
  assert.equal((await readSite()).published_deploy.id, baseId);
  const draft = existing || await deployDelta({base, files, receipt, draft:true, baseHasEdge:true, titlePrefix,
    getBytes: path => { assert.ok(blobs.has(path), 'Unexpected upload: ' + path); return blobs.get(path); }});
  receipt.preview = draft.id;
  const host = immutableHost(draft.id);
  await checkRegionalPages(host, files, receipt, config);
  await checkReceiver();
  const current = (await readSite()).published_deploy;
  assert.ok(current.id === baseId && current.locked);
  const temp = new URL(receiptFile.href + '.' + process.pid + '.tmp');
  await writeFile(temp, JSON.stringify(receipt, null, 2) + '\n');
  await rename(temp, receiptFile);
  console.log('Aperçu vérifié', host);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  assert.ok(process.argv.length === 4 && ['--dry-run','--prepare'].includes(process.argv[2]));
  await prepareRegionalDelta(process.argv[3], process.argv[2] === '--dry-run', englishRelease);
}
