import {
  localApplicationOverviewHref,
  localApplicationOverviewLabel,
  renderLocalEnquiry,
} from '../../src/data/geo/english-local-enquiries.mjs';

const route = /^\/en\/locations\/(websites|ai-automation|applications|crm)\/[a-z0-9]+(?:-[a-z0-9]+)*-(?:[0-9]{5}|2[ab][0-9]{3})\/$/;
const archivedFamilies = {
  websites: {axis: 'sites', overview: 'Website design overview'},
  'ai-automation': {axis: 'automatisation', overview: 'SEO and AI automation overview'},
  applications: {axis: 'applications', overview: 'Custom business applications overview'},
  crm: {axis: 'crm', overview: 'CRM and sales automation overview'},
};
const mainTag = '<main id="content" class="english-resource">';
const costIntro = '<section><h2>What will it cost, and how do you start?</h2><p><a href="/en/pricing/">View the current public prices in euros</a>. Flex-Web confirms scope, integrations, third-party costs, delivery schedule and responsibilities in a quote. Custom applications and advanced AI require an individual estimate. No delivery date or ranking is implied by this guide.</p>';
const oldAction = '<a class="action" href="/en/contact/">Send your project brief</a>';
const relatedIntro = '<section><h2>Related services and locations</h2><nav>';
const opaqueMarkup = /<!--|<(?:script|style|template|textarea|noscript|iframe|pre|code|svg|math|xmp|plaintext)\b/i;

export function isEnglishLocalEnquiryPath(path) {
  return typeof path === 'string' && route.test(path);
}

function uniquePosition(text, part) {
  const index = text.indexOf(part);
  return index >= 0 && text.indexOf(part, index + part.length) === -1 ? index : -1;
}

function matchesArchivedHead(head, path) {
  if (!/^\s*<!doctype html>\s*<html lang="en">\s*<head>/i.test(head)) return false;
  const markup = head.replace(/<!--[\s\S]*?-->|<(script|style|title)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  if (/<(?:base|template|noscript)\b/i.test(markup)) return false;
  const links = markup.match(/<link\b[^<>]*>/gi) || [];
  const canonicals = links.filter(link => {
    const rel = link.match(/\srel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    return rel && (rel[1] || rel[2] || rel[3] || '').toLowerCase().split(/\s+/).includes('canonical');
  });
  if (canonicals.length !== 1 || canonicals[0] !== '<link rel="canonical" href="https://flex-web.fr' + path + '">') return false;
  return !(markup.match(/<meta\b[^<>]*>/gi) || []).some(meta =>
    /\sname\s*=\s*["']?(?:robots|googlebot|bingbot)\b/i.test(meta) && /\b(?:noindex|none)\b/i.test(meta));
}

// These pages have a known, immutable Astro layout. Match its editorial section
// before changing individual bytes; an unrecognised or updated page passes through.
export function applyEnglishLocalEnquiries(path, html) {
  const match = route.exec(path);
  if (!match) return html;
  const headEnd = uniquePosition(html, '</head>');
  if (headEnd < 0 || !matchesArchivedHead(html.slice(0, headEnd), path)) return html;
  const mainStart = uniquePosition(html, mainTag);
  const mainEnd = uniquePosition(html, '</main>');
  if (mainStart < headEnd || mainEnd < mainStart) return html;
  const beforeMain = html.slice(headEnd + '</head>'.length, mainStart);
  if (!/^\s*<body>/.test(beforeMain) || !/<\/header>\s*$/.test(beforeMain) || opaqueMarkup.test(beforeMain)) return html;
  const main = html.slice(mainStart, mainEnd);
  // The archived guide's main contains only ordinary editorial markup. A raw
  // text element or commented example must never be treated as a live anchor.
  if (opaqueMarkup.test(main)) return html;
  const costStart = uniquePosition(main, costIntro);
  const relatedStart = uniquePosition(main, relatedIntro);
  if (costStart < 0 || relatedStart < 0) return html;
  const actionStart = costStart + costIntro.length;
  if (uniquePosition(main, oldAction) !== actionStart || main.slice(actionStart, relatedStart).trimEnd() !== oldAction + '</section>') return html;
  const family = match[1];
  const {axis, overview} = archivedFamilies[family];
  const overviewStart = relatedStart + relatedIntro.length;
  const oldOverview = '<a href="/en/' + family + '/">' + overview + '</a>';
  if (uniquePosition(main, oldOverview) !== overviewStart) return html;
  let suffix = main.slice(actionStart + oldAction.length);
  if (axis === 'applications') {
    suffix = main.slice(actionStart + oldAction.length, overviewStart)
      + '<a href="' + localApplicationOverviewHref + '">' + localApplicationOverviewLabel + '</a>'
      + main.slice(overviewStart + oldOverview.length);
  }
  return html.slice(0, mainStart + actionStart) + renderLocalEnquiry(axis) + suffix + html.slice(mainEnd);
}
