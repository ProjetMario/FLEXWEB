import { entrepreneurPages } from '../../data/geo/entrepreneurs';
import { evidenceDate, footNationPaths } from '../../../acquisition-mobile/src/data/mobile-evidence.mjs';
import { acquisitionPages } from '../../data/geo/acquisition-pages';
import { editorialDates, previouslyReviewedDates } from '../../data/geo/editorial-dates';
import { allPages as applicationPages, updated as applicationsUpdated } from '../../data/applications/content.mjs';
import { frenchWebAppGuides } from "../../data/geo/web-app-pages";
import { englishPages } from "../../data/geo/pages";
import { geoUpdatedOn } from "../../data/geo/site";
import { getCollection } from "astro:content";
import journalData from "../../data/journalArticles.json";
import { isIndexableMobileLocation, mobileLocationPath } from "../../data/location-indexing";

import { realizations } from "../../data/realizations";

const site = "https://flex-web.fr";
const updatedPages: Record<string, string> = {
  ...Object.fromEntries(Object.values(footNationPaths).map(path => [path, evidenceDate])),
  ...Object.fromEntries(entrepreneurPages.map(page => [page.path, page.updatedOn])),
  "/crm-automatisation-entreprise/": geoUpdatedOn,
  ...Object.fromEntries(applicationPages.map(page => [page.path, applicationsUpdated])),
  "/privacy/": geoUpdatedOn,
  ...Object.fromEntries([...englishPages,...frenchWebAppGuides].map(page => [page.path, geoUpdatedOn])),
  "/about/": "2026-10-01",
  "/journal/": "2026-10-01",
  "/journal/assistant-ia-interne-entreprise/": "2026-10-28",
  "/specialites/artisans/": "2026-10-01",
  "/specialites/immobilier/": "2026-10-01",
  "/specialites/entreprises-services/": "2026-10-01",
  "/outils/calculateur-temps-economise/": "2026-10-01",
  "/outils/demo-crm/": "2026-10-01",
  "/creation-site-internet-montmelian/": "2026-09-23",
  "/": "2026-09-30",
  "/creation-site-internet/": "2026-10-28",
  "/pricing/": "2026-09-24",
  "/automatisation-ia/": "2026-10-28",
  "/automatisation-ia-savoie/": "2026-10-28",
  "/automatisation-ia-haute-savoie/": "2026-10-28",
  "/creation-site-internet-savoie/": "2026-10-01",
  "/creation-site-internet-haute-savoie/": "2026-10-01",
  "/creation-application-mobile-savoie/": "2026-10-01",
  "/creation-application-mobile-haute-savoie/": "2026-10-01",
  "/realisations/foot-nation/": "2026-09-30",
  "/realisations/2savoie-immo/": "2026-09-30",
  "/realisations/serrurier73/": "2026-09-30",
  "/journal/taches-automatiser-pme/": "2026-10-01",
  "/journal/connecter-demandes-crm/": "2026-10-28",
  "/journal/automatisation-ou-application-sur-mesure/": "2026-10-01",
  "/creation-application-mobile/": "2026-10-28",
  "/cgv/": "2026-09-24",
  "/journal/combien-coute-site-internet-savoie/": "2026-10-01",
  "/journal/site-internet-artisan-haute-savoie/": "2026-09-24",
  "/zones-intervention/": "2026-09-20",
  "/creation-site-internet-saint-alban-leysse/": "2026-09-20",
  "/creation-site-internet-albertville/": "2026-09-20",
  "/creation-site-internet-annemasse/": "2026-09-20",
};

export const corePages = async () => {
  const staticPages = [
    ...entrepreneurPages.map(page => ({ url: page.path, priority: 0.8, changefreq: "monthly" })),
    { url: "/application-metier-sur-mesure/", priority: 0.8, changefreq: "monthly" },
    { url: "/crm-automatisation-entreprise/", priority: 0.9, changefreq: "monthly" },
    ...applicationPages.map(page => ({ url: page.path, priority: 0.8, changefreq: "monthly" })),
    ...acquisitionPages.map(page => ({ url: page.path, priority: 0.8, changefreq: "monthly" })),
    ...Object.values(footNationPaths).map(url => ({ url, priority: 0.7, changefreq: "monthly" })),
    ...[...englishPages,...frenchWebAppGuides].map(page => ({ url: page.path, priority: 0.8, changefreq: "monthly" })),
    { url: "/", priority: 1.0, changefreq: "weekly" },
    { url: "/about/", priority: 0.8, changefreq: "monthly" },
    { url: "/contact/", priority: 0.8, changefreq: "monthly" },
    { url: "/pricing/", priority: 0.9, changefreq: "monthly" },
    { url: "/automatisation-ia/", priority: 0.9, changefreq: "monthly" },
    { url: "/automatisation-ia-savoie/", priority: 0.8, changefreq: "monthly" },
    { url: "/automatisation-ia-haute-savoie/", priority: 0.8, changefreq: "monthly" },
    { url: "/creation-site-internet/", priority: 0.9, changefreq: "monthly" },
    { url: "/creation-application-mobile/", priority: 0.9, changefreq: "monthly" },
    { url: "/specialites/artisans/", priority: 0.85, changefreq: "monthly" },
    { url: "/specialites/immobilier/", priority: 0.85, changefreq: "monthly" },
    { url: "/specialites/entreprises-services/", priority: 0.85, changefreq: "monthly" },
    { url: "/outils/calculateur-temps-economise/", priority: 0.8, changefreq: "monthly" },
    { url: "/outils/demo-crm/", priority: 0.8, changefreq: "monthly" },
    { url: "/journal/", priority: 0.8, changefreq: "weekly" },
    { url: "/zones-intervention/", priority: 0.7, changefreq: "monthly" },
    { url: "/privacy/", priority: 0.5, changefreq: "yearly" },
    { url: "/mentions-legales/", priority: 0.5, changefreq: "yearly" },
    { url: "/cgv/", priority: 0.5, changefreq: "yearly" },
  ];

  const [locations, services] = await Promise.all([
    getCollection("locations", ({ data }) => !data.isDraft),
    getCollection("services", ({ data }) => !data.isDraft),
  ]);

  // All website location FAQs now describe the revised public catalogue.
  for (const {data} of locations) {
    const route = `/${data.slug}/`;
    if (!updatedPages[route] || updatedPages[route] < "2026-09-24") updatedPages[route] = "2026-09-24";
  }

  const locationPages = locations.map(({ data }) => ({
    url: `/${data.slug}/`,
    priority: 0.7,
    changefreq: "monthly",
  }));

  const mobileLocationPages = locations.filter(({data}) => isIndexableMobileLocation(data)).map(({ data }) => ({
    url: mobileLocationPath(data),
    priority: 0.7,
    changefreq: "monthly",
  }));

  const servicePages = services.map((entry) => ({
    url: `/${entry.id}/`,
    priority: 0.8,
    changefreq: "monthly",
  }));

  const journalPages = journalData
    .filter((item) => item.slug)
    .map((item) => ({
      url: `/journal/${item.slug}/`,
      priority: 0.7,
      changefreq: "yearly",
    }));

  const candidates = [
    ...staticPages,
    {url:"/realisations/",priority:0.8,changefreq:"monthly"},
    ...realizations.map(p=>({url:`/realisations/${p.slug}/`,priority:0.7,changefreq:"monthly"})),
    ...locationPages,
    ...mobileLocationPages,
    ...servicePages,
    ...journalPages,
  ];
  const allPages = Array.from(new Map(candidates.map(page => [page.url, page])).values());

  return allPages.map(p=>({url:p.url,lastmod:editorialDates[p.url] ?? previouslyReviewedDates[p.url] ?? (p.url === '/realisations/' ? realizations.map(p => p.updatedOn).sort().at(-1) : realizations.find(project => p.url === `/realisations/${project.slug}/`)?.updatedOn) ?? updatedPages[p.url] ?? (p.url.startsWith('/realisations/')?'2026-09-15':undefined),family:p.url.startsWith('/en/')?'english':p.url.startsWith('/creation-site-internet-')?'territoires':'principal'}));
};
