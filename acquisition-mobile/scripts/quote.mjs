import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { renderToString } from 'react-dom/server';

const require = createRequire(import.meta.url);
// Netlify query rules match complete sets of parameter names.
const legacyRules = ['application', 'app'].flatMap(service =>
  [' offre=:offre utm_source=:source', ' utm_source=:source', ' offre=:offre', ''].map(parameters =>
    `/demarrer/ service=${service}${parameters} /demarrer/application/ 200!`
  )
).join('\n') + '\n';
const legacyScript = `<script>(() => {
  const url = new URL(location.href);
  const service = (url.searchParams.get('service') || '').toLowerCase();
  if (service === 'application' || service === 'app') {
    url.pathname = '/demarrer/application/';
    location.replace(url.href);
  }
})();</script>`;

function replaceOnce(text, original, replacement) {
  const start = text.indexOf(original);
  if (start === -1 || text.indexOf(original, start + original.length) !== -1) {
    throw new Error('Le formulaire de production a changé. Expression attendue une fois : ' + original);
  }
  return text.slice(0, start) + replacement + text.slice(start + original.length);
}

function dataModule(source) {
  return 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
}

// Render the exact same component sent to the browser, with the local server React runtime.
async function renderForm(source, read, prefix) {
  const imports = source.match(/^import\{j as e\}from"\.\/jsx-runtime\.[\w-]+\.js";import\{r as a\}from"\.\/index\.[\w-]+\.js";(import\{[^}]+\}from)"\.\/(api\.[\w-]+\.js)";/);
  if (!imports) throw new Error('Imports du formulaire de production non reconnus');
  const jsx = pathToFileURL(require.resolve('react/jsx-runtime')).href;
  const react = pathToFileURL(require.resolve('react')).href;
  const api = dataModule(await read('/_astro/' + imports[2]));
  let entry = source.slice(imports[0].length);
  const discovery = entry.match(/from"(\.\/QuoteDiscovery\.[a-f0-9]+\.js)";/);
  if (discovery) {
    const helper = await read('/_astro/' + discovery[1].slice(2));
    entry = replaceOnce(entry, discovery[1], dataModule(helper));
  }
  const server = `import e from "${jsx}";import a from "${react}";${imports[1]}"${api}";${entry}`;
  const { default: Form } = await import(dataModule(server));
  return renderToString(React.createElement(Form), { identifierPrefix: prefix });
}

export async function buildQuote({ baseline, output }) {
  const html = await readFile(join(baseline, 'demarrer/index.html'), 'utf8');
  const island = html.match(/(<astro-island\b[^>]*component-url="\/_astro\/(StartProject\.[\w-]+\.js)"[^>]*>)([\s\S]*?)<!--astro:end--><\/astro-island>/);
  if (!island || !/<meta name="robots" content="[^"]*noindex/.test(html)) {
    throw new Error('Îlot Astro ou directive noindex manquants dans le formulaire publié');
  }
  const prefix = island[1].match(/\bprefix="([^"]+)"/)?.[1];
  if (!prefix) throw new Error('Préfixe React du formulaire introuvable');
  let source = await readFile(join(baseline, '_astro', island[2]), 'utf8');
  source = replaceOnce(source, '[i,I]=a.useState("site")', '[i,I]=a.useState("application")');
  source = replaceOnce(source,
    'n=(t.get("service")||"").toLowerCase(),d=["automation","ia","seo"].includes(n)?"automation":["application","app"].includes(n)?"application":"site"',
    'd="application"');
  source = replaceOnce(source, 'className:"flow-price",children:r?"Sur devis":',
    'className:"flow-price",children:i==="application"?`À partir de ${f(o.setupCents)} TTC`:r?"Sur devis":');

  const hash = createHash('sha256').update(source).digest('hex').slice(0, 16);
  const moduleName = `StartApplication.${hash}.js`;
  const markup = await renderForm(source, path => readFile(join(baseline, path)), prefix);
  const opening = replaceOnce(island[1], island[2], moduleName);
  const rendered = replaceOnce(html, island[0], opening + markup + '<!--astro:end--></astro-island>');
  const page = replaceOnce(rendered, '<title>Démarrer mon projet — FLEX-WEB</title>',
    '<title>Demander un devis pour une application mobile — Flex-Web</title>');

  let redirects;
  try {
    redirects = await readFile(join(output, '_redirects'), 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    redirects = await readFile(join(baseline, '_redirects'), 'utf8');
  }
  if (!redirects.startsWith(legacyRules)) redirects = legacyRules + redirects;
  const files = new Map([['_redirects', redirects]]);
  const read = asset => asset === '/_astro/' + moduleName ? source : readFile(join(baseline, asset));
  for (const [path, candidate] of [
    ['/demarrer/application/index.html', page],
    ['/demarrer/index.html', replaceOnce(html, '<head>', '<head>' + legacyScript)],
  ]) {
    for (const [asset, bytes] of await addQuoteDiscovery(path, candidate, read)) {
      files.set(asset.slice(1), bytes);
    }
  }
  for (const [name, contents] of files) {
    await mkdir(dirname(join(output, name)), { recursive: true });
    await writeFile(join(output, name), contents);
  }
  return [...files.keys()];
}

// The released general and mobile quote forms use archived React components.
// Preserve their selections, request identity and original API connection.
export async function addQuoteDiscovery(path, html, read) {
  if (!['/demarrer/index.html', '/demarrer/application/index.html'].includes(path)) {
    throw new Error('Unexpected quote route ' + path);
  }
  const island = html.match(/(<astro-island\b[^>]*component-url="(\/_astro\/Start(?:Project|Application)\.[\w-]+\.js)"[^>]*>)([\s\S]*?)<!--astro:end--><\/astro-island>/);
  if (!island) throw new Error('Missing archived quote form on ' + path);
  const prefix = island[1].match(/\bprefix="([^"]+)"/)?.[1];
  if (!prefix) throw new Error('Missing quote hydration prefix on ' + path);

  const helper = await readFile(new URL('../../src/lib/declared-source.mjs', import.meta.url));
  const hashed = (label, bytes) => '/_astro/' + label + '.' + createHash('sha256').update(bytes).digest('hex').slice(0, 16) + '.js';
  const helperPath = hashed('QuoteDiscovery', helper);
  const sourcePath = island[2];
  let source = String(await read(sourcePath));
  const question = 'e.jsxs("label",{children:["Votre besoin",';
  source = replaceOnce(source, question, 'fwDiscoveryField(a.createElement,{defaultValue:""}),' + question);
  const originalMessage = 'message:`${d}\nConditions à confirmer dans une proposition adaptée avant tout paiement.\n\nBesoin du client :\n${s.message}`';
  source = replaceOnce(source, originalMessage,
    'message:fwQuoteMessage({summary:d,declaredSource:P.current.elements.declaredSource.value},s.message)');
  source += '\nimport {renderDiscoveryField as fwDiscoveryField,buildQuoteMessage as fwQuoteMessage} from"./' + helperPath.split('/').pop() + '";\n';
  const label = sourcePath.includes('StartApplication.') ? 'StartApplication' : 'StartProject';
  const nextPath = hashed(label, source);
  const markup = await renderForm(source, asset => asset === helperPath ? helper : read(asset), prefix);
  const opening = replaceOnce(island[1], sourcePath, nextPath);
  return new Map([
    [path, Buffer.from(replaceOnce(html, island[0], opening + markup + '<!--astro:end--></astro-island>'))],
    [helperPath, helper],
    [nextPath, Buffer.from(source)],
  ]);
}
