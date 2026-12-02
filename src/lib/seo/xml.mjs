export const origin='https://flex-web.fr';
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function chunks(items,size=2000){if(!Number.isInteger(size)||size<1)throw new Error('Invalid chunk size');return Array.from({length:Math.ceil(items.length/size)},(_,i)=>items.slice(i*size,(i+1)*size));}
export const sitemapIndex=paths=>`<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map(p=>`<sitemap><loc>${origin}${escape(p)}</loc></sitemap>`).join('')}</sitemapindex>`;
export function urlset(items) {
  const namespace = items.some(item => item.alternates) ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml"' : '';
  const rows = items.map(({url, lastmod, alternates}) => {
    const links = Object.entries(alternates ?? {}).map(([language, path]) =>
      `<xhtml:link rel="alternate" hreflang="${escape(language)}" href="${origin}${escape(path)}"/>`).join('');
    const date = lastmod ? `<lastmod>${escape(lastmod)}</lastmod>` : '';
    return `<url><loc>${origin}${escape(url)}</loc>${date}${links}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${namespace}>${rows.join('')}</urlset>`;
}
