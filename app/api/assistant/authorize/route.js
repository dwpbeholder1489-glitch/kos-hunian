import { authorizeParams, bearer, boundedBody, businessId, callback, database, issuer, json } from '@/lib/assistantOAuth';

export function GET(request) {
  const params = new URL(request.url).searchParams;
  if (!authorizeParams(params)) return json({ error: 'invalid_request' }, 400);
  const url = new URL('/assistant-connect', issuer());
  url.search = params.toString();
  return new Response(null, {
    status: 303, headers: { Location: url.toString(), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  });
}

export async function POST(request) {
  if (request.headers.get('origin') !== issuer()) return json({ error: 'invalid_request' }, 400);
  const body = await boundedBody(request, 'application/json');
  if (typeof body?.query !== 'string') return json({ error: 'invalid_request' }, 400);
  const params = authorizeParams(new URLSearchParams(body.query));
  if (!params) return json({ error: 'invalid_request' }, 400);
  if (body.decision === 'deny') return json({ redirect: callback(params.client, params.state, { error: 'access_denied' }) });
  if (body.decision !== 'allow' || typeof body.business !== 'string' || !businessId.test(body.business)) {
    return json({ error: 'invalid_request' }, 400);
  }
  const token = bearer(request);
  if (!token) return json({ error: 'session_required' }, 401);

  const { data, error } = await database(token).rpc('assistant_oauth_issue', {
    p_business: body.business, p_challenge: params.challenge, p_client: params.client.key,
  });
  if (error || !data) return json({ error: 'activation_required' }, error?.code === '42501' ? 403 : 400);
  return json({ redirect: callback(params.client, params.state, { code: data }) });
}
