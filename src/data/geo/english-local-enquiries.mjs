export const localApplicationOverviewHref = '/en/applications/web-mobile-or-desktop/';
export const localApplicationOverviewLabel = 'Compare web, mobile and desktop applications';

const enquiries = {
  sites: {
    service: 'site',
    prompt: 'Tell us whether the site is for a personal project or a business, what visitors should be able to do and whether you already have a domain.',
    label: 'Describe your website project in English',
    frenchQuote: {href: '/demarrer/?service=site', label: 'Request a website quote in French'},
  },
  automatisation: {
    service: 'automation',
    prompt: 'For SEO, share the page you want customers to find. For automation, describe one repeated task, the tools involved and who checks the result.',
    label: 'Describe your SEO or automation project in English',
    frenchQuote: {href: '/demarrer/?service=automation', label: 'Request an automation quote in French'},
  },
  applications: {
    service: 'application',
    prompt: 'Tell us who will use your app, the first task they need to complete and whether they need a browser, a phone or an installed desktop app.',
    label: 'Describe your application project in English',
  },
  crm: {
    service: 'automation',
    prompt: 'Describe how a new enquiry reaches you, where you keep its details and who needs to follow up. A spreadsheet is a useful starting point if you have no CRM yet.',
    label: 'Describe your CRM project in English',
  },
};

/** Render the same links in the Astro page and in the published catalogue. */
export function renderLocalEnquiry(axis) {
  if (!Object.hasOwn(enquiries, axis)) throw new Error('Unknown local enquiry service: ' + axis);
  const {service, prompt, label, frenchQuote} = enquiries[axis];
  const parts = [
    `<p>Choose “Request a quote” under “Subject” on the English form. ${prompt}</p>`,
    `<a class="action" href="/en/contact/#contact-form" data-conversion-event="contact_form_click" data-conversion-service="${service}">${label}</a>`,
  ];
  if (frenchQuote) {
    parts.push(`<p><a href="${frenchQuote.href}" hreflang="fr" data-conversion-event="quote_click" data-conversion-service="${service}">${frenchQuote.label}</a></p>`);
  }
  return parts.join('\n');
}
