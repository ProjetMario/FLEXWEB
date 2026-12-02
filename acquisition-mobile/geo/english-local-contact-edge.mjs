import publicContact from '../redesign/contact/edge/public-contact.js';
import {applyEnglishLocalEnquiries, isEnglishLocalEnquiryPath} from './english-local-enquiries.mjs';

export default async function englishLocalContact(request, context) {
  const {pathname: path, hostname} = new URL(request.url);
  if (request.method !== 'GET' || !isEnglishLocalEnquiryPath(path)) return publicContact(request, context);

  const response = await publicContact(request, context);
  if (response?.status !== 200 || !/^text\/html\b/i.test(response.headers.get('content-type') || '')) return response;
  // Netlify applies a blanket noindex header on its preview hosts, even for
  // the same canonical, indexable HTML served on the public domain.
  if (hostname === 'flex-web.fr' && /\b(?:noindex|none)\b/i.test(response.headers.get('x-robots-tag') || '')) return response;
  const html = await response.clone().text();
  const body = applyEnglishLocalEnquiries(path, html);
  if (body === html) return response;
  const headers = new Headers(response.headers);
  for (const name of ['content-length', 'content-encoding', 'etag', 'last-modified']) headers.delete(name);
  return new Response(body, {status: response.status, statusText: response.statusText, headers});
}
