import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { priceTiers } from '../src/data/pricing.mjs';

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

const mobileFormPath = '/demarrer/application/index.html';
const mobileTeam = 'Votre interlocuteur est à Voglans, en Savoie.';
const mobileArea = 'Nous accompagnons les projets en France et en Suisse romande à distance, en français ou en anglais.';
const mobileBudgetNote = 'Ces budgets sont indicatifs. Le devis précise les fonctionnalités, les intégrations et les coûts éventuels.';
const mobilePriceMarker = '\nconst fwMobileQuotePrices=';
export const mobileQuoteDictionaryPath = '/language-assets/data/fr-en/page-8165419bdf39dade.json';

function translateMobileOfferNames(translations) {
  for (const tier of priceTiers.mobile) {
    if (tier.name.fr !== tier.name.en) translations[tier.name.fr] = tier.name.en;
  }
  return translations;
}

// The reader translates each text node. An option label, its price, and
// the complete comparison sentence are separate text nodes after hydration.
export function applyMobileQuoteEnglishDictionary(json) {
  const translations = translateMobileOfferNames(JSON.parse(json));
  const summary = lang => priceTiers.mobile.map(t => lang === 'fr'
    ? t.name.fr + ' : ' + t.price.fr : t.name.en + ': ' + t.price.en).join(' · ');
  const englishNote = 'These budgets are indicative. The quote specifies the features, integrations and any additional costs.';
  translations[mobileTeam] = 'Your contact is based in Voglans, Savoie.';
  translations[mobileArea] = 'We work remotely with clients in France and French-speaking Switzerland, in French or English.';
  translations[mobileBudgetNote] = englishNote;
  translations[summary('fr')+'. '+mobileBudgetNote] = summary('en')+'. '+englishNote;
  for (const tier of priceTiers.mobile) {
    translations[tier.price.fr] = tier.price.en;
    translations[tier.name.fr+' — '+tier.price.fr] = tier.name.en+' — '+tier.price.en;
  }
  translations['Trois budgets pour votre application'] = 'Three budget ranges for your app';
  translations['Depuis Voglans, en Savoie, nous accompagnons les projets en France et en Suisse romande à distance, en français ou en anglais.'] =
    'From Voglans in Savoie, we work remotely with clients in France and French-speaking Switzerland, in French or English.';
  return JSON.stringify(translations);
}

// The archived component also contains the website intake. Replace only its
// application copy and keep the existing field values, quote contract and hooks.
function withMobilePrices(source) {
  const prices = Object.fromEntries(priceTiers.mobile.map(tier => [tier.id, tier.price.fr]));
  const priceData = mobilePriceMarker + JSON.stringify(prices) + ';\n';
  if (source.includes(mobilePriceMarker)) {
    const data = source.match(/\nconst fwMobileQuotePrices=\{[^\n]+\};\n/);
    if (!data) throw new Error('Unexpected mobile quote price data');
    return replaceOnce(source,data[0],priceData);
  }
  const replacements = [
    ['t.setupCents?`à partir de ${f(t.setupCents)} TTC`:"sur devis"',
      'i==="application"?fwMobileQuotePrices[t.tier]:t.setupCents?`à partir de ${f(t.setupCents)} TTC`:"sur devis"'],
    ['i==="application"?`À partir de ${f(o.setupCents)} TTC`',
      'i==="application"?fwMobileQuotePrices[o.tier]'],
    ['${o.setupCents?`, à partir de ${f(o.setupCents)} TTC`:""}',
      '${i==="application" ? ", " + fwMobileQuotePrices[o.tier] : o.setupCents?`, à partir de ${f(o.setupCents)} TTC`:""}'],
    ['"Essentielle : à partir de 1 990 € TTC · Business : à partir de 4 990 € TTC · Premium : à partir de 9 990 € TTC. Le devis précise le périmètre."',
      'F.map(t=>t.name+" : "+fwMobileQuotePrices[t.tier]).join(" · ")+". " + ' + JSON.stringify(mobileBudgetNote)],
    ['"Un interlocuteur en Savoie"', JSON.stringify(mobileTeam)],
    ['"Un accompagnement partout en France"', JSON.stringify(mobileArea)],
  ];
  for (const [original, replacement] of replacements) source = replaceOnce(source, original, replacement);
  return source + priceData;
}

// Apply the query to the application selector once, in the existing mount effect.
// F is the same option list used to render the application form. Preserve the
// archived request identifiers and let subsequent changes use React's normal handler.
function withMobileQuoteOffer(source) {
  const original = 'k(m=>({...m,planId:C,source:(t.get("utm_source")||"site").slice(0,160)}))';
  const selected = 'k(m=>({...m,planId:C,applicationTier:F.find(offer=>offer.tier===t.get("offre"))?.tier??m.applicationTier,source:(t.get("utm_source")||"site").slice(0,160)}))';
  if (source.includes(selected)) return source;
  return replaceOnce(source, original, selected);
}

// HTML before hydration is independent of the query string. Keep its original
// bytes, including the form markup, except for the content-addressed module URL.
export async function applyMobileQuoteOffer(path, html, read) {
  if (path !== mobileFormPath) throw new Error('Unexpected mobile quote route ' + path);
  const match = html.match(/<astro-island\b[^>]*\bcomponent-url="(\/_astro\/StartApplication\.[\w-]+\.js)"[^>]*>/);
  if (!match) throw new Error('Missing mobile quote component');
  const source = withMobileQuoteOffer(String(await read(match[1])));
  const hash = createHash('sha256').update(source).digest('hex').slice(0, 16);
  const bundle = '/_astro/StartApplication.' + hash + '.js';
  const dictionary = translateMobileOfferNames(JSON.parse(String(await read(mobileQuoteDictionaryPath))));
  return new Map([
    [path, Buffer.from(replaceOnce(html, match[0], match[0].replace(match[1], bundle)))],
    [bundle, Buffer.from(source)],
    [mobileQuoteDictionaryPath, Buffer.from(JSON.stringify(dictionary))],
  ]);
}

// Return only the rendered page and its content-addressed client component.
// read(path) must read from the very same deployment as html.
export async function applyMobileQuotePricing(path, html, read) {
  if (path !== mobileFormPath) throw new Error('Unexpected mobile quote route ' + path);
  const island = html.match(/(<astro-island\b[^>]*component-url="(\/_astro\/StartApplication\.[\w-]+\.js)"[^>]*>)([\s\S]*?)<!--astro:end--><\/astro-island>/);
  if (!island) throw new Error('Missing mobile quote component');
  const prefix = island[1].match(/\bprefix="([^"]+)"/)?.[1];
  if (!prefix) throw new Error('Missing mobile quote hydration prefix');
  const source = withMobilePrices(String(await read(island[2])));
  const digest = createHash('sha256').update(source).digest('hex').slice(0, 16);
  const nextPath = '/_astro/StartApplication.' + digest + '.js';
  const opening = replaceOnce(island[1], island[2], nextPath);
  const markup = await renderForm(source, read, prefix);
  return new Map([
    [path, Buffer.from(replaceOnce(html, island[0], opening + markup + '<!--astro:end--></astro-island>'))],
    [nextPath, Buffer.from(source)],
  ]);
}

// Render the exact same component sent to the browser, with the local server React runtime.
async function renderForm(source, read, prefix) {
  const imports = source.match(/^import\{j as e\}from"\.\/jsx-runtime\.[\w-]+\.js";import\{r as a\}from"\.\/index\.[\w-]+\.js";(import\{[^}]+\}from)"\.\/(api\.[\w-]+\.js)";/);
  if (!imports) throw new Error('Imports du formulaire de production non reconnus');
  const jsx = pathToFileURL(require.resolve('react/jsx-runtime')).href;
  const react = pathToFileURL(require.resolve('react')).href;
  const api = dataModule(await read('/_astro/' + imports[2]));
  let entry = source.slice(imports[0].length);
  for (const [,module] of entry.matchAll(/from"(\.\/(?:QuoteDiscovery|QuoteOffers)\.[a-f0-9]+\.js)";/g)) {
    const helper = await read('/_astro/' + module.slice(2));
    entry = replaceOnce(entry, module, dataModule(helper));
  }
  const server = `import e from "${jsx}";import a from "${react}";${imports[1]}"${api}";${entry}`;
  const { default: Form } = await import(dataModule(server));
  return renderToString(React.createElement(Form), { identifierPrefix: prefix });
}

// Touch only the archived form's presentation. Its service, offer, options and
// submission code continue to be owned by the original hydrated React island.
function withQuotePanel(source, helper) {
  const priorImport = source.match(/from"(\.\/QuoteOffers\.[a-f0-9]{16}\.js)";/);
  if (priorImport) return replaceOnce(source, priorImport[1], helper);

  const select = 'e.jsx("select",{name:i==="application"?"applicationTier":"planId"';
  source = replaceOnce(source, select, select + ',id:i==="automation"?void 0:"choix-formule"');

  const price = 't.setupCents?`à partir de ${f(t.setupCents)} TTC`:"sur devis"';
  const oldLabel = source.includes('t.name," — ",i==="application"?fwMobileQuotePrices[t.tier]:')
    ? 'i==="application"?fwMobileQuotePrices[t.tier]:' + price : price;
  source = replaceOnce(source, 't.name," — ",' + oldLabel,
    't.name," — ",fwQuotePrice(i,t.tier||t.id)??(' + price + ')');

  // Both archived entries repeat all three budgets below the selector. The new
  // panel carries them once. In narrow layouts the link jumps to its comparison.
  const budgetNotes = /!r&&e\.jsx\("p",\{className:"flow-note",children:"Essentielle : [^"]+"\}\),r&&i==="application"&&e\.jsx\("p",\{className:"flow-note",children:[^}]+\}\)(?=,fwDiscoveryField\()/;
  const match = budgetNotes.exec(source);
  if (!match) throw new Error('Résumés attendus sous le choix de formule introuvables');
  source = replaceOnce(source, match[0],
    'i!=="automation"&&e.jsx("a",{className:"quote-offers-jump",href:"#comparer-offres",children:"Comparer les trois offres"})');

  const aside = 'e.jsxs("aside",{className:"flow-aside"';
  const selectedExtras = 'i==="site"&&y.length?e.jsx("ul",{className:"flow-list",children:y.map(t=>e.jsxs("li",{children:[t.name," : +",f(t.monthlyCents)," TTC / mois"]},t.id))}):null';
  source = replaceOnce(source, aside, 'i==="site"||i==="application"?fwQuoteOffers(a.createElement,i,o.tier||o.id,'+selectedExtras+'):'+aside);
  return source + '\nimport {renderQuoteOffers as fwQuoteOffers,quoteOfferPrice as fwQuotePrice} from"'+helper+'";\n';
}

export async function applyQuotePanel(path, html, read) {
  const formName = path === mobileFormPath ? 'StartApplication' : path === '/demarrer/index.html' ? 'StartProject' : null;
  if (!formName) throw new Error('Unexpected quote route ' + path);
  const island = html.match(/(<astro-island\b[^>]*component-url="(\/_astro\/Start(?:Application|Project)\.[\w-]+\.js)"[^>]*>)([\s\S]*?)<!--astro:end--><\/astro-island>/);
  const prefix = island?.[1].match(/\bprefix="([^"]+)"/)?.[1];
  if (!prefix || !island[2].startsWith('/_astro/'+formName+'.')) throw new Error('Îlot de devis inattendu sur ' + path);
  const [component, style, original] = await Promise.all([
    readFile(new URL('../src/components/quote-offers.mjs', import.meta.url), 'utf8'),
    readFile(new URL('../src/styles/quote-offers.css', import.meta.url)),
    read(island[2]),
  ]);
  const helper = replaceOnce(component, "import { priceTiers } from '../data/pricing.mjs';", 'const priceTiers='+JSON.stringify(priceTiers)+';');
  const asset = (name,extension,bytes) => '/_astro/'+name+'.'+createHash('sha256').update(bytes).digest('hex').slice(0,16)+'.'+extension;
  const helperPath = asset('QuoteOffers','js',helper), cssPath = asset('QuoteOffers','css',style);
  const bundle = withQuotePanel(String(original),'./'+helperPath.split('/').pop());
  const bundlePath = asset(formName,'js',bundle);
  const markup = await renderForm(bundle, name => name === helperPath ? helper : read(name), prefix);
  const opening = replaceOnce(island[1],island[2],bundlePath);
  html = replaceOnce(html, island[0],opening+markup+'<!--astro:end--></astro-island>');
  const css = '<link rel="stylesheet" href="'+cssPath+'">';
  const priorStyle = html.match(/<link rel="stylesheet" href="\/_astro\/QuoteOffers\.[a-f0-9]{16}\.css">/);
  html = priorStyle ? replaceOnce(html,priorStyle[0],css) : replaceOnce(html,'</head>',css+'</head>');
  return new Map([[path,Buffer.from(html)], [bundlePath,Buffer.from(bundle)], [helperPath,Buffer.from(helper)], [cssPath,style]]);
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
    const discovered = await addQuoteDiscovery(path, candidate, read);
    const updated = await applyQuotePanel(path, String(discovered.get(path)), asset => discovered.get(asset) ?? read(asset));
    for (const [asset, bytes] of [...discovered, ...updated]) {
      if (asset.startsWith('/_astro/Start') && !updated.has(asset)) continue;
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
  if (path === mobileFormPath) source = withMobileQuoteOffer(withMobilePrices(source));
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
