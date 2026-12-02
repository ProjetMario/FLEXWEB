import englishLocalContact from './english-local-contact-edge.mjs';
import {applyIndividualQuote, isIndividualQuotePath} from './individual-quote.mjs';

export default async function individualQuote(request, context) {
  const path = new URL(request.url).pathname;
  const response = await englishLocalContact(request, context);
  if (request.method !== 'GET' || !isIndividualQuotePath(path) ||
      response?.status !== 200 || !/^text\/html\b/i.test(response.headers.get('content-type') || '')) return response;
  const html = await response.clone().text();
  const body = applyIndividualQuote(path, html);
  if (body === html) return response;
  const headers = new Headers(response.headers);
  for (const name of ['content-length','content-encoding','etag','last-modified']) headers.delete(name);
  return new Response(body, {status:response.status, statusText:response.statusText, headers});
}
