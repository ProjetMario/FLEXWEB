import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { territorialWebsiteRoutes } from "../../acquisition-mobile/src/data/cited-website-quotes.mjs";
import { offerForIntake, publicQuoteSchema, assertStandardQuote } from "../../apps/saas-platform/lib/automation/core.ts";

// Run after the public-site build. These checks compare published HTML/JSON-LD
// with the intake contract, so a correct catalogue alone is not sufficient.
const dist = fileURLToPath(new URL("../../dist/", import.meta.url));
const expected = [
  { id: "essentielle", service: "site", tier: "simple", euros: 299 },
  { id: "visibilite", service: "site", tier: "visibility", euros: 590 },
  { id: "crm-automation", service: "automation", tier: "crm", euros: 990 },
] as const;
const readPage = (path: string) => readFileSync(join(dist, path), "utf8");
const decode = (text: string) => text
  .replace(/&#(\d+);/g, (_, number) => String.fromCodePoint(Number(number)))
  .replace(/&#x([\da-f]+);/gi, (_, number) => String.fromCodePoint(parseInt(number, 16)))
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ");
const visibleText = (html: string) => decode(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " "))
  .normalize("NFKC").replace(/\s+/g, " ");
function schemas(html: string): Record<string, any>[] {
  return [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
    .flatMap((match) => {
      const parsed = JSON.parse(match[1]);
      return parsed["@graph"] || [parsed];
    });
}

test("home and pricing expose exactly three priced offers with correct intake selections", () => {
  for (const path of ["index.html", "pricing/index.html"]) {
    const html = readPage(path);
    const cards = [...html.matchAll(/<article\b[^>]*id="offre-([^"]+)"[^>]*>([\s\S]*?)<\/article>/g)];
    assert.deepEqual(cards.map((card) => card[1]), expected.map((offer) => offer.id), path);
    for (const offer of expected) {
      const card = cards.find((entry) => entry[1] === offer.id)![2];
      assert.match(visibleText(card), new RegExp(`${offer.euros}\\s*€\\s*TTC`), `${path}: ${offer.id}`);
      assert.match(visibleText(card), /Paiement unique/);
      const href = decode(card.match(/<a\b[^>]*href="([^"]+)"/)![1]);
      const url = new URL(href, "https://flex-web.fr");
      assert.equal(url.pathname, "/demarrer/");
      assert.equal(url.searchParams.get("service"), offer.service);
      assert.equal(url.searchParams.get("offre"), offer.id);
      assert.match(visibleText(card), /Devis gratuit avant tout paiement/);
    }
    assert.match(visibleText(cards[0][2]), /jusqu’à 5 pages/i);
    assert.match(visibleText(cards[1][2]), /5 pages et plus, selon le périmètre validé au devis/);
    for (const term of ["Google", "Bing", "SEO", "GEO"]) assert.ok(visibleText(cards[1][2]).includes(term));
    for (const term of ["CRM", "contacts", "devis", "factures", "tâches répétitives"]) assert.ok(visibleText(cards[2][2]).includes(term));
    const text = visibleText(html);
    assert.match(text, /49\s*€\s*TTC \/ mois/);
    assert.match(text, /99\s*€\s*TTC \/ mois/);
  }
});

test("pricing JSON-LD separates three one-time TTC prices from two monthly options", () => {
  const html = readPage("pricing/index.html");
  const catalogues = schemas(html).filter((item) => item["@type"] === "OfferCatalog");
  assert.equal(catalogues.length, 1);
  const offers = catalogues[0].itemListElement;
  assert.deepEqual(offers.map((offer: any) => Number(offer.price)), [299, 590, 990, 49, 99]);
  for (const [index, offer] of offers.entries()) {
    assert.equal(offer["@type"], "Offer");
    assert.equal(offer.priceCurrency, "EUR");
    assert.equal(offer.priceSpecification.valueAddedTaxIncluded, true);
    assert.equal(offer.priceSpecification.price, offer.price);
    if (index < 3) {
      assert.equal(new URL(offer.url).searchParams.get("offre"), expected[index].id);
      assert.equal(offer.priceSpecification.unitText, undefined);
    } else {
      assert.equal(offer.priceSpecification.unitText, "mois");
      assert.equal(new URL(offer.url).hash, "#options");
    }
  }
  const faq = schemas(html).find((item) => item["@type"] === "FAQPage");
  assert.ok(faq.mainEntity.some((item: any) => /aucune position ni présence/.test(item.acceptedAnswer.text)));
});

test("local website pages show three TTC tiers, a Premium floor and a separately priced CRM", () => {
  // Use the location sources so the non-geographic budget guide is tested separately.
  const locationDir = fileURLToPath(new URL("../../src/content/locations/", import.meta.url));
  const locations = readdirSync(locationDir).filter(name => name.startsWith("creation-site-internet-") && name.endsWith(".md"))
    .filter(name => /^isDraft: false$/m.test(readFileSync(join(locationDir, name), "utf8")));
  assert.ok(locations.length >= 200, "published local website inventory");
  const names = ["Essentielle", "Business", "Premium"];
  const prices = ["299 € TTC", "590 € TTC", "Dès 990 € TTC"];
  const legacyDestinations = ["/demarrer/?service=site&offre=essentielle", "/demarrer/?service=site&offre=visibilite", "/contact/"];
  const tierDestinations = ["/demarrer/?service=site&offre=essentielle", "/demarrer/?service=site&offre=business", "/demarrer/?service=site&offre=premium"];
  const tierSpecificLocations = territorialWebsiteRoutes.map(route => route.slice(1, -1) + ".md");
  for (const location of tierSpecificLocations) assert.ok(locations.includes(location), location);
  for (const location of locations) {
    const destinations = tierSpecificLocations.includes(location) ? tierDestinations : legacyDestinations;
    const html = readPage(`${location.slice(0, -3)}/index.html`);
    const graph = schemas(html);
    const offers = graph.find(item => item["@type"] === "Service")?.offers;
    assert.deepEqual(offers?.map((offer: any) => offer.name), names, location);
    const table = html.match(/<section\b[^>]*id="tarifs-web"[^>]*>[\s\S]*?<\/section>/)?.[0];
    assert.ok(table, location);
    const rows = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].slice(1);
    assert.equal(rows.length, 3, location);
    const faq = graph.find(item => item["@type"] === "FAQPage")?.mainEntity;
    const question = faq?.find((item: any) => /^Quel(?: est le)? prix /i.test(item.name));
    assert.ok(question, location);
    const answer = question.acceptedAnswer.text;
    assert.ok(visibleText(html).includes(answer.normalize("NFKC").replace(/\s+/g, " ")), location);
    for (const [i, offer] of offers.entries()) {
      assert.equal(offer.priceCurrency, "EUR", location);
      assert.equal(offer.priceSpecification.priceCurrency, "EUR", location);
      assert.equal(offer.priceSpecification.valueAddedTaxIncluded, true, location);
      assert.equal(offer.url, `https://flex-web.fr${destinations[i]}`, location);
      assert.ok(decode(rows[i][1]).includes(`href="${destinations[i]}"`), location);
      for (const phrase of [names[i], prices[i], offer.description]) {
        assert.ok(visibleText(rows[i][1]).includes(phrase), location);
        assert.ok(answer.includes(phrase), location);
      }
    }
    assert.deepEqual(offers.map((offer: any) => offer.price), [299, 590, undefined], location);
    assert.deepEqual(offers.map((offer: any) => offer.priceSpecification.price), [299, 590, undefined], location);
    assert.deepEqual(offers.map((offer: any) => offer.priceSpecification.minPrice), [undefined, undefined, 990], location);
    assert.match(visibleText(html), /prestation distincte d’installation d’un CRM[^.]*?990 € TTC/, location);
    assert.doesNotMatch(visibleText(html), /deux (?:formules|offres) (?:web|de site|et des options)/i, location);
  }
});

test("budget pages expose the current website prices separately from optional running costs", () => {
  for (const route of ["creation-site-internet-pas-cher", "en/affordable-websites"]) {
    const html = readPage(`${route}/index.html`);
    const service = schemas(html).find((item) => item["@type"] === "Service");
    assert.ok(service, `${route}: missing service`);
    assert.deepEqual(service.offers.map((offer: any) => Number(offer.price)), [299, 590], route);
    for (const offer of service.offers) {
      assert.equal(offer.priceCurrency, "EUR");
      assert.equal(offer.priceSpecification.valueAddedTaxIncluded, true);
      assert.equal(new URL(offer.url).searchParams.get("service"), "site");
    }
    const text = visibleText(html);
    assert.match(text, /299/); assert.match(text, /590/);
    assert.match(text, /facultativ|optional/i);
    assert.match(text, /hébergement|hosting/i);
    assert.match(text, /séparément|separately/i);
  }
});

test("public offer links resolve to server-owned prices while extra pages remain scoped and legacy terms stay intact", () => {
  const catalogue = schemas(readPage("pricing/index.html")).find((item) => item["@type"] === "OfferCatalog");
  for (const offer of expected) {
    const rendered = catalogue.itemListElement.find((item: any) => new URL(item.url).searchParams.get("offre") === offer.id);
    assert.ok(rendered);
    const request = publicQuoteSchema.parse({ version: "2026-09-24-ttc", service: offer.service, tier: offer.tier, options: [] });
    const snapshot = offerForIntake({ planId: offer.id, publicQuote: request });
    assert.equal(snapshot.setupCents, Number(rendered.price) * 100);
    assert.equal(snapshot.monthlyCents, 0);
    assert.equal(snapshot.taxBasis, "TTC");
    if (offer.service === "automation") {
      assert.equal(snapshot.quoteOnly, true);
      assert.equal(snapshot.pages, 0);
      assert.throws(() => assertStandardQuote(snapshot));
    } else {
      assertStandardQuote(snapshot);
      assert.equal(snapshot.pages, 5);
      if (offer.tier === "visibility") assert.ok(snapshot.features.some((feature) => /5 pages et plus, selon le périmètre validé au devis/.test(feature)));
    }
  }
  const historic = offerForIntake({ planId: "achat", publicQuote: publicQuoteSchema.parse({ version: "2026-09-11-ttc", service: "site", tier: "complete", options: [] }) });
  assert.equal(historic.name, "Site vitrine complet");
  assert.equal(historic.setupCents, 99000);
  assert.equal(historic.quoteOnly, false);
});
