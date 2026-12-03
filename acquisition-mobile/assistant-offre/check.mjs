import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {parse} from 'parse5';
import {offerSitemapPath} from './sitemap.mjs';
import {sha} from '../scripts/baseline.mjs';
import {assistantRoutes, ASSET_PATH} from './ui.mjs';
import {DEFAULT_KEY, pageFingerprint} from '../../scripts/seo/indexnow-submit.mjs';

const protectedRoutes = ['/', '/en/', '/demarrer/', '/demarrer/application/', '/contact/', '/en/contact/'];
const publicHost = 'https://flex-web.fr';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function get(host, route) {
  const response = await fetch(new URL(route, host), {redirect:'error', signal:AbortSignal.timeout(45000)});
  assert.equal(response.status, 200, route);
  return response;
}
export async function protectedResponses(host, routes = protectedRoutes) {
  const entries = await Promise.all(routes.map(async path => {
    const response = await get(host, path);
    return [path, hash(Buffer.from(await response.arrayBuffer()))];
  }));
  return Object.fromEntries(entries);
}
function elements(node, predicate, matches = []) {
  if (predicate(node)) matches.push(node);
  for (const child of node.childNodes ?? []) elements(child, predicate, matches);
  return matches;
}
const attr = (node, name) => node.attrs?.find(item => item.name === name)?.value;

export async function checkAssistantPages(host, files, receipt) {
  if (host !== publicHost) {
    assert.equal(new URL(host).hostname, receipt.preview + '--flex-webb.netlify.app');
    assert.match(receipt.baselinePreview, /^[0-9a-f]{24}$/);
    const base = 'https://' + receipt.baselinePreview + '--flex-webb.netlify.app';
    const [before, after] = await Promise.all([protectedResponses(base), protectedResponses(host)]);
    assert.deepEqual(after, before, 'Les réponses de l’accueil et des formulaires doivent rester identiques');
  }
  if (receipt.singlePage) {
    await Promise.all(['/sitemap.xml',offerSitemapPath(receipt.singlePage)].map(async path => {
      const response = await get(host,path);
      assert.equal(sha(Buffer.from(await response.arrayBuffer())),files[path],path + ' doit correspondre au XML certifié');
    }));
  }
  await Promise.all([...assistantRoutes].map(async route => {
    const response = await get(host, route);
    const html = await response.text();
    pageFingerprint(html, publicHost + route, host === publicHost ? response.headers.get('x-robots-tag') || '' : '');
    const doc = parse(html);
    assert.equal(elements(doc, n => n.tagName === 'h1').length, 1, route);
    const blocks = elements(doc, n => attr(n, 'data-offer-assistant') !== undefined);
    assert.equal(blocks.length, 1, route);
    for (const name of ['service','audience','scope'])
      assert.ok(elements(blocks[0], n => n.tagName === 'input' && attr(n,'name') === name).length >= 2, route + name);
    assert.equal(elements(doc,n => n.tagName === 'script' && attr(n,'src') === ASSET_PATH).length, 1, route);
    assert.ok(files[route + 'index.html']);
  }));
  const asset = await get(host, ASSET_PATH);
  assert.equal(hash(Buffer.from(await asset.arrayBuffer())), receipt.clientSha256);
  assert.equal((await (await get(host, '/' + DEFAULT_KEY + '.txt')).text()).trim(), DEFAULT_KEY);
}
