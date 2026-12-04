import { boundedBody, clientByRedirect, clientMetadata, json } from '@/lib/assistantOAuth';

export async function POST(request) {
  const body = await boundedBody(request, 'application/json');
  const id = clientByRedirect(body?.redirect_uris);
  if (!id) return json({ error: 'invalid_redirect_uri', error_description: 'Hanya ChatGPT dan Claude yang didukung.' }, 400);
  // Klien publik tetap per aplikasi chat dengan callback persis. Registrasi tidak membuat rahasia.
  return json(clientMetadata(id), 201);
}
