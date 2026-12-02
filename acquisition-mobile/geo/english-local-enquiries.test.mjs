import assert from 'node:assert/strict';
import test from 'node:test';
import {renderLocalEnquiry, localApplicationOverviewHref, localApplicationOverviewLabel} from '../../src/data/geo/english-local-enquiries.mjs';
import {applyEnglishLocalEnquiries, isEnglishLocalEnquiryPath} from './english-local-enquiries.mjs';
import publicContact from '../redesign/contact/edge/public-contact.js';
import localContact from './english-local-contact-edge.mjs';

const origin = 'https://flex-web.fr';
const cost = '<section><h2>What will it cost, and how do you start?</h2><p><a href="/en/pricing/">View the current public prices in euros</a>. Flex-Web confirms scope, integrations, third-party costs, delivery schedule and responsibilities in a quote. Custom applications and advanced AI require an individual estimate. No delivery date or ranking is implied by this guide.</p>';
const action = '<a class="action" href="/en/contact/">Send your project brief</a>';
const oldOverview = '<a href="/en/applications/">Custom business applications overview</a>';
const newOverview = '<a href="' + localApplicationOverviewHref + '">' + localApplicationOverviewLabel + '</a>';

function archived(path) {
  const family = path.split('/')[3];
  const titles = {websites:'Website design', 'ai-automation':'SEO and AI automation', applications:'Custom business applications', crm:'CRM and sales automation'};
  const overview = titles[family] ? '<a href="/en/' + family + '/">' + titles[family] + ' overview</a>' : '';
  return '<!DOCTYPE html><html lang="en"><head><link rel="canonical" href="' + origin + path + '"></head><body>'
    + '<header><nav><a href="/en/contact/">Contact</a></nav></header><main id="content" class="english-resource"><h1>Saint-Pierre</h1>'
    + cost + action + '</section> <section><h2>Related services and locations</h2><nav>' + overview + '</nav></section>'
    + '<aside><a class="action" href="/en/contact/">Discuss your project</a></aside></main><footer>Flex-Web</footer></body></html>';
}

const axes = {websites:'sites', 'ai-automation':'automatisation', applications:'applications', crm:'crm'};
for (const [family, axis] of Object.entries(axes)) {
  test('matches the Astro action exactly on archived ' + family + ' pages', () => {
    const path = '/en/locations/' + family + '/saint-pierre-97416/';
    const before = archived(path);
    const actions = renderLocalEnquiry(axis);
    assert.ok(actions.includes('href="/en/contact/#contact-form"'));
    assert.ok(actions.includes('data-conversion-event="contact_form_click"'));
    assert.ok(actions.includes('Request a quote'));
    assert.doesNotMatch(actions, /mailto:|utm_|clientType=|generate_lead|<script/);
    const quotes = [...actions.matchAll(/href="(\/demarrer\/[^"]*)"/g)].map(match => match[1]);
    const expectedQuotes = {sites:['/demarrer/?service=site'], automatisation:['/demarrer/?service=automation'], applications:[], crm:[]};
    assert.deepEqual(quotes, expectedQuotes[axis]);
    const after = applyEnglishLocalEnquiries(path, before);
    let expected = before.replace(action, actions);
    if (axis === 'applications') expected = expected.replace(oldOverview, newOverview);
    assert.equal(after, expected);
    assert.equal(applyEnglishLocalEnquiries(path, after), after);
  });
}

test('protects the homepage, forms, directories, aliases and unrecognised pages', () => {
  const route = '/en/locations/applications/ajaccio-2a004/';
  const source = archived(route);
  assert.equal(isEnglishLocalEnquiryPath(route), true);
  for (const other of ['/', '/en/', '/en/contact/', '/demarrer/', '/demarrer/application/', '/api/automation/intake',
    '/en/locations/crm/', '/en/locations/crm/page/12/', '/en/locations/crm/not-a-commune/',
    route + '?source=private', route.toUpperCase(), '/territoires/applications/ajaccio-2a004/']) {
    assert.equal(isEnglishLocalEnquiryPath(other), false);
    assert.equal(applyEnglishLocalEnquiries(other, source), source);
  }
  for (const wrong of [
    source.replace('lang="en"', 'lang="fr"'),
    source.replace(origin + route, origin + '/en/'),
    source.replace('</head>', '<meta name="robots" content="noindex"></head>'),
    source.replace('</head>', '<base href="https://example.org/"></head>'),
    source.replace('</head>', '<link rel="canonical" href="' + origin + route + '"></head>'),
    source.replace(action, action + action),
    source.replace(oldOverview, '<a href="/en/applications/">A newer editorial choice</a>'),
    source.replace(cost, '<!--' + cost + '-->'),
  ]) assert.equal(applyEnglishLocalEnquiries(route, wrong), wrong);
});

test('the legacy HTTP handler retains the same responses outside successful English guides', async () => {
  const paths = ['/', '/en/', '/en/contact/', '/demarrer/', '/demarrer/application/', '/en/locations/crm/', '/sitemap.xml'];
  const candidate = '/en/locations/websites/saint-pierre-97416/';
  for (const path of [...paths, candidate]) {
    const html = archived(path);
    const cases = path === candidate
      ? [['GET', 404, {}], ['HEAD', 200, {}], ['GET', 200, {'X-Robots-Tag':'noindex'}], ['GET', 200, {'Content-Type':'text/plain'}]]
      : [['GET', 200, {}]];
    for (const [method, status, extra] of cases) {
      const request = new Request(origin + path, {method});
      const context = {next:() => new Response(html, {status, headers:{'Content-Type':'text/html', ...extra}})};
      const expected = await publicContact(request, context);
      const actual = await localContact(request, context);
      if (!expected) { assert.equal(actual, expected); continue; }
      assert.equal(actual.status, expected.status);
      assert.deepEqual([...actual.headers], [...expected.headers]);
      assert.equal(await actual.text(), await expected.text());
    }
  }
});
