import assert from 'node:assert/strict';
import {parse} from 'parse5';
import {localMobileProjects, renderLocalMobileProject} from '../../src/data/geo/local-mobile-projects.mjs';
import {offersReviewed, proofStore, publicAudience, publicProof, publishedPackageSummary} from '../../src/data/geo/offer-summary.mjs';

const summaryRoutes = ['/llms.txt', '/llms-full.txt', '/ai-overview.txt'];
export const geoResourceRoutes = [...summaryRoutes, ...Object.keys(localMobileProjects)];

function sectionByHeading(text, headings, update) {
  const sections = text.split(/(?=^## (?!#))/m);
  const index = sections.findIndex(section => headings.includes(section.split('\n',1)[0]));
  assert.notEqual(index,-1,'Missing section: ' + headings.join(' / '));
  const old = sections[index];
  sections[index] = old.split('\n',1)[0] + '\n' + update(old.substring(old.indexOf('\n') + 1).trimEnd()) + '\n\n';
  return sections.join('');
}

function refreshPublishedSummary(text) {
  // Retain editorial sections, links and non-package offers from the live deployment.
  let updated = sectionByHeading(text,['## Tarifs publics','## Tarifs publiés'], body => {
    const options = body.includes('### Autres prestations et options\n')
      ? body.split('### Autres prestations et options\n')[1]
      : body.split('\n').filter(line => !/^- (?:Offre (?:Essentielle|Business|Premium) |Site (?:vitrine |de 5 pages))/.test(line)).join('\n');
    return publishedPackageSummary + '\n' + options.replace('Automatisation IA sur mesure et applications :','Automatisation IA sur mesure :');
  });
  updated = updated
    .replace(/^> Flex-Web[^\n]*/m, '> ' + publicAudience)
    .replace(/^- (?:Zone d’intervention|Publics et zone d’intervention) :[^\n]+/m, '- Zone et publics : entreprises et particuliers en France, en Suisse romande et en Belgique francophone. Autres pays francophones à distance selon le devis.')
    .replace(/^Date de dernière révision de la partie applications mobiles : [\d-]+/m, 'Date de dernière révision des offres web et mobiles : ' + offersReviewed);
  if (updated.includes('## Zones couvertes\n')) updated = sectionByHeading(updated,['## Zones couvertes'],() => publicAudience);
  if (updated.includes('## Activités\n')) updated = sectionByHeading(updated,['## Activités'],() => 'Flex-Web intervient auprès des entreprises et des particuliers pour la création de sites internet, le référencement, les applications web et mobiles et l’automatisation de tâches. Le devis fixe le périmètre, les accès, les contrôles, le calendrier et les éventuels frais tiers.');
  if (updated.includes('## Développement mobile pour entreprises et particuliers\n')) {
    updated = sectionByHeading(updated,['## Développement mobile pour entreprises et particuliers'],body => {
      const links = body.split('\n').filter(line => line.startsWith('- ['));
      if (!links.some(line => line.includes(proofStore))) links.unshift('- [FootNation sur l’App Store](' + proofStore + ')');
      return publicProof + '\n' + links.join('\n');
    });
  }
  return updated.trimEnd()+'\n';
}

function projectSection(html, project) {
  const nodes = [];
  function visit(node) {
    if (node.tagName === 'section') nodes.push(node);
    for (const child of node.childNodes ?? []) visit(child);
  }
  visit(parse(html,{sourceCodeLocationInfo:true}));
  const newSection = renderLocalMobileProject(project,{archived:true});
  const previous = nodes.find(n => n.attrs.some(a => a.name === 'aria-labelledby' && a.value === 'local-application-brief'));
  const heading = n => n.childNodes.find(child => child.tagName === 'h2')?.childNodes[0]?.value;
  if (project.lang === 'en' && !previous) {
    const section = nodes.find(node => heading(node) === 'What should your project solve?');
    assert.ok(section,'English application section missing');
    return html.slice(0,section.sourceCodeLocation.startOffset) + newSection + html.slice(section.sourceCodeLocation.endOffset);
  }
  const start = previous ?? nodes.find(n => heading(n) === 'Définir votre projet');
  const end = previous ?? nodes.find(n => heading(n) === 'Préparer le devis');
  assert.ok(start && end && start.parentNode === end.parentNode, 'Local application sections missing');
  assert.ok(!html.slice(start.sourceCodeLocation.endOffset, end.sourceCodeLocation.startOffset).trim(), 'Local application sections changed order or have intervening content');
  return html.slice(0,start.sourceCodeLocation.startOffset) + newSection + html.slice(end.sourceCodeLocation.endOffset);
}

export function updatedGeoResource(route, text) {
  if (summaryRoutes.includes(route)) return refreshPublishedSummary(text);
  assert.ok(Object.hasOwn(localMobileProjects,route),'Unexpected GEO resource: ' + route);
  return projectSection(text,localMobileProjects[route]);
}
