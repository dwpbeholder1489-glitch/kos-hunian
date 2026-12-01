import { boundedBody, clientMetadata, json } from '@/lib/assistantOAuth';

export async function POST(request) {
  const body = await boundedBody(request, 'application/json');
  const client = clientMetadata();
  if (!body || !Array.isArray(body.redirect_uris) || body.redirect_uris.length !== 1
      || body.redirect_uris[0] !== client.redirect_uris[0]) {
    return json({ error: 'invalid_redirect_uri' }, 400);
  }
  // One public client and an exact callback for this connector. Registration creates no credentials.
  return json(client, 201);
}
