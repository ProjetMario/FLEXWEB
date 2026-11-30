import assert from 'node:assert/strict';
import test from 'node:test';
import {priceTiers} from '../src/data/pricing.mjs';
import {geoResourceRoutes,updatedGeoResource} from './public-resources.mjs';

test('updating the published summaries includes all six pricing tiers and retains other services and links', () => {
  const archived = '# Flex-Web\n\n> Flex-Web en Savoie.\n\n## Tarifs publics\n- Site vitrine simple : 299 € TTC.\n- Site vitrine complet : 990 € TTC.\n- Maintenance avec modifications : 49 € TTC par mois.\n\n## Pages principales\n- [Contact](https://flex-web.fr/contact/)\n\n## Développement mobile pour entreprises et particuliers\nTexte du 23 novembre.\n- [FootNation](https://flex-web.fr/realisations/footnation/)\n';
  for (const route of geoResourceRoutes.filter(path => path.endsWith('.txt'))) {
    const result = updatedGeoResource(route,archived);
    for (const tier of [...priceTiers.web,...priceTiers.mobile]) assert.ok(result.includes(`${tier.name.fr} — ${tier.price.fr}`));
    assert.match(result,/Suisse romande et en Belgique francophone/);
    assert.match(result,/FLEX IMMO comme développeur/);
    assert.match(result,/https:\/\/flex-web.fr\/contact\//);
    assert.match(result,/Maintenance avec modifications : 49 € TTC par mois/);
    assert.doesNotMatch(result,/Site vitrine complet/);
    assert.equal(updatedGeoResource(route,result),result);
  }
});

test('the four local briefs preserve adjacent content and pick the right native language', () => {
  const fr='<section><h2>Définir votre projet</h2></section> <section><h2>Préparer le devis</h2></section>';
  const en='<section><h2>What should your project solve?</h2></section>';
  for(const route of geoResourceRoutes.filter(path => path.endsWith('/'))) {
    const english = route.startsWith('/en/');
    const html='<main><h1>Page</h1>'+(english ? en : fr)+'<section><h2>Sources</h2></section></main>';
    const updated=updatedGeoResource(route,html);
    assert.match(updated,/<main><h1>Page<\/h1><section aria-labelledby="local-application-brief">/);
    assert.match(updated,/<section><h2>Sources<\/h2><\/section><\/main>$/);
    assert.ok(updated.includes(english ? 'Illustrative example' : 'Exemple illustratif'));
    assert.ok(updated.includes(route.includes('pantin') ? 'www.pantin.fr' : 'musees-troyes.com'));
    assert.equal(updatedGeoResource(route,updated),updated);
  }
  assert.throws(()=>updatedGeoResource('/unrelated/','hello'));
});
