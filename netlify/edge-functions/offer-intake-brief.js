import {enrichOfferIntake, guideIdPattern} from '../../acquisition-mobile/assistant-offre/brief.mjs';

const path = '/api/automation/intake';
const forms = ['/demarrer/', '/demarrer/application/'];
const cookieName = '__Host-fw-offer-guide';
const wireLimit = 24000; // Same limit as the existing automation proxy.

// Keep the original stream available to the proxy for unassisted, malformed or
// oversized requests, including chunked bodies without Content-Length.
async function readSmallJSON(request) {
  const reader = request.clone().body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let size = 0, text = '';
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      size += value.byteLength;
      if (size > wireLimit) {
        void reader.cancel().catch(() => {});
        return null;
      }
      text += decoder.decode(value, {stream:true});
    }
  } catch { return null; }
  finally { reader.releaseLock(); }
}

function navigationCookie(request) {
  const cookies = (request.headers.get('cookie') || '').split(';').map(c => c.trim())
    .filter(c => c.startsWith(cookieName + '='));
  if (cookies.length === 0) return null;
  return cookies.length === 1 ? cookies[0].slice(cookieName.length + 1) : '';
}

async function markNavigation(request, url, context) {
  const dest = request.headers.get('sec-fetch-dest');
  const purpose = (request.headers.get('sec-purpose') || '') + ' ' + (request.headers.get('purpose') || '');
  if ((dest && dest !== 'document') || /prefetch|prerender/i.test(purpose)) return;
  const ids = url.searchParams.getAll('fw_guide');
  const service = url.pathname === '/demarrer/application/' ? 'application' : 'site';
  const matchesService = service === 'application' || (url.searchParams.get('service') || 'site') === 'site';
  const marked = matchesService && ids.length === 1 && guideIdPattern.test(ids[0]);
  if (!marked && navigationCookie(request) === null) return;

  const response = await context.next();
  if (response.status !== 304 && (response.status !== 200 || !response.headers.get('content-type')?.includes('text/html'))) return response;
  const value = marked ? service + '.' + ids[0] : '';
  const age = marked ? 1800 : 0;
  const headers = new Headers(response.headers);
  headers.append('set-cookie', cookieName + '=' + value + '; Path=/; Max-Age=' + age + '; HttpOnly; Secure; SameSite=Strict');
  headers.set('cache-control', 'private, no-store');
  return new Response(response.body, {status:response.status, statusText:response.statusText, headers});
}

export default async function offerIntakeBrief(request, context) {
  const url = new URL(request.url);
  if (request.method === 'GET' && forms.includes(url.pathname)) return markNavigation(request, url, context);
  if (request.method !== 'POST' || url.pathname !== path ||
      request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json' ||
      Number(request.headers.get('content-length')) > wireLimit) return;
  const data = await readSmallJSON(request);
  const enriched = enrichOfferIntake(data, navigationCookie(request));
  if (enriched === data) return;

  let body = JSON.stringify(enriched);
  if (new TextEncoder().encode(body).length > wireLimit) {
    enriched.message = data.message;
    body = JSON.stringify(enriched);
  }
  const headers = new Headers(request.headers);
  headers.delete('content-length');
  return context.next(new Request(request, {headers, body}));
}

export const config = {path:[path, ...forms], method:['GET','POST']};
