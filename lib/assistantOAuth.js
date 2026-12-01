import { createClient } from '@supabase/supabase-js';

const CHATGPT_CALLBACK = 'https://chatgpt.com/connector_platform_oauth_redirect';
const CLIENT_ID = 'prasara-chatgpt';
export const SCOPE = 'reports:read';
const proof = /^[A-Za-z0-9_-]{43}$/;
export const businessId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const reportDate = /^\d{4}-\d{2}-\d{2}$/;

export function issuer() {
  return new URL(process.env.ASSISTANT_ISSUER || 'https://prasara-id.vercel.app').origin;
}

export function resource() {
  return issuer() + '/api/assistant/mcp';
}

export function bearer(request) {
  return /^Bearer ([\w.-]+)$/i.exec(request.headers.get('authorization') || '')?.[1];
}

export function database(token) {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(token && { global: { headers: { Authorization: `Bearer ${token}` } } }),
  });
}

export function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

export async function boundedBody(request, type) {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== type || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let body = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 8192) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
    return type === 'application/json' ? JSON.parse(body) : new URLSearchParams(body);
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export function clientMetadata() {
  return {
    client_id: CLIENT_ID, client_name: 'ChatGPT',
    redirect_uris: [CHATGPT_CALLBACK], grant_types: ['authorization_code'],
    response_types: ['code'], token_endpoint_auth_method: 'none', scope: SCOPE,
  };
}

export function authorizeParams(params) {
  const state = params.get('state') || '';
  const challenge = params.get('code_challenge') || '';
  if (params.get('client_id') !== CLIENT_ID || params.get('redirect_uri') !== CHATGPT_CALLBACK
      || params.get('response_type') !== 'code' || params.get('code_challenge_method') !== 'S256'
      || !proof.test(challenge) || state.length < 1 || state.length > 1024
      || params.get('resource') !== resource()
      || (params.has('scope') && params.get('scope') !== SCOPE)) return null;
  return { state, challenge };
}

export function callback(state, params) {
  const url = new URL(CHATGPT_CALLBACK);
  url.search = new URLSearchParams({ ...params, state, iss: issuer() });
  return url.toString();
}

export function tokenParams(params) {
  if (!params || params.get('grant_type') !== 'authorization_code' || params.get('client_id') !== CLIENT_ID
      || params.get('redirect_uri') !== CHATGPT_CALLBACK
      || params.get('resource') !== resource()) return null;
  return { p_code: params.get('code'), p_verifier: params.get('code_verifier') };
}
